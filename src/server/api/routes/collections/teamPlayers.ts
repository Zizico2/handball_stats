import { zValidator } from "@hono/zod-validator";
import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import z from "zod";
import { clientIdSchema, newPlayerNumberSchema } from "@/datamodel";
import { dbRowToTeamPlayer } from "@/db";
import * as schema from "@/db/schema";
import type { ApiEnv } from "@/server/api/types";
import { getDb } from "@/server/db";
import { getTeamsByClientId } from "@/server/dbClientIds";
import { idsSchema, teamPlayersArraySchema } from "./shared";

const playerParam = zValidator("param", z.object({ id: clientIdSchema }));
const restoreFields = z.object({ number: newPlayerNumberSchema.optional() });
const editFields = restoreFields
  .extend({
    name: z.string().trim().min(1).optional(),
    isGoalkeeper: z.boolean().optional(),
  })
  .refine(
    (fields) =>
      fields.name !== undefined ||
      fields.number !== undefined ||
      fields.isGoalkeeper !== undefined,
  );

async function listPlayers(userId: string, archived: boolean) {
  const db = await getDb();
  const rows = await db
    .select({
      player: schema.teamPlayers,
      teamClientId: schema.teams.clientId,
    })
    .from(schema.teamPlayers)
    .innerJoin(
      schema.teams,
      and(
        eq(schema.teams.userId, schema.teamPlayers.userId),
        eq(schema.teams.id, schema.teamPlayers.teamId),
      ),
    )
    .where(
      and(
        eq(schema.teamPlayers.userId, userId),
        archived
          ? isNotNull(schema.teamPlayers.archivedAt)
          : isNull(schema.teamPlayers.archivedAt),
      ),
    );

  return rows.map(({ player, teamClientId }) =>
    dbRowToTeamPlayer(player, teamClientId),
  );
}

function numberConflict() {
  return new HTTPException(409, { message: "Shirt number already in use" });
}

async function changePlayer(
  userId: string,
  id: string,
  fields: { name?: string; number?: number; isGoalkeeper?: boolean },
  restore: boolean,
) {
  const db = await getDb();
  const players = schema.teamPlayers;
  const target = and(
    eq(players.userId, userId),
    eq(players.clientId, id),
    restore ? isNotNull(players.archivedAt) : isNull(players.archivedAt),
  );
  const other = alias(players, "other");
  const available = notExists(
    db
      .select({ id: other.id })
      .from(other)
      .where(
        and(
          eq(other.userId, userId),
          eq(other.teamId, players.teamId),
          isNull(other.archivedAt),
          eq(other.number, fields.number ?? players.number),
          sql`${other.id} <> ${players.id}`,
        ),
      ),
  );
  const [before, updated] = await db.batch([
    db.select({ id: players.id }).from(players).where(target),
    db
      .update(players)
      .set({ ...fields, archivedAt: null })
      .where(and(target, available))
      .returning({ id: players.id }),
  ]);
  if (!before.length)
    throw new HTTPException(404, { message: "Player not found" });
  if (!updated.length) throw numberConflict();
}

export const teamPlayersRoutes = new Hono<ApiEnv>()
  .get("/", async (c) => c.json(await listPlayers(c.env.userId, false)))
  .get("/archived", async (c) => c.json(await listPlayers(c.env.userId, true)))
  .patch("/:id", playerParam, zValidator("json", editFields), async (c) => {
    await changePlayer(
      c.env.userId,
      c.req.valid("param").id,
      c.req.valid("json"),
      false,
    );
    return c.body(null, 204);
  })
  .post(
    "/:id/restore",
    playerParam,
    zValidator("json", restoreFields),
    async (c) => {
      await changePlayer(
        c.env.userId,
        c.req.valid("param").id,
        c.req.valid("json"),
        true,
      );
      return c.body(null, 204);
    },
  )
  .post("/", zValidator("json", teamPlayersArraySchema), async (c) => {
    const items = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();
    const teamsByClientId = await getTeamsByClientId(
      db,
      userId,
      items.map((item) => item.teamId),
    );

    const seen = new Set<string>();
    const values = items.map((item) => {
      const team = teamsByClientId.get(item.teamId);
      if (!team) throw new HTTPException(400, { message: "Unknown team" });
      const key = `${team.id}/${item.number}`;
      if (seen.has(key)) throw numberConflict();
      seen.add(key);
      return sql`(${item.id},${team.id},${item.name},${item.number},${item.isGoalkeeper ? 1 : 0})`;
    });
    // Guard the entire import in the write statement so a concurrent tab can't
    // claim a shirt between validation and insertion. Both writes share one batch.
    const [inserted] = await db.batch([
      db
        .insert(schema.teamPlayers)
        .select(sql`
          WITH incoming(client_id, team_id, name, number, is_goalkeeper) AS (
            VALUES ${sql.join(values, sql`, `)}
          )
          SELECT NULL, ${userId}, client_id, team_id, name, number, is_goalkeeper, NULL
          FROM incoming
          WHERE NOT EXISTS (
            SELECT 1 FROM incoming i
            JOIN team_players p ON p.team_id = i.team_id AND p.number = i.number
            WHERE p.user_id = ${userId} AND p.archived_at IS NULL
          )
        `)
        .returning({ id: schema.teamPlayers.id }),
      // Only new arrivals with unused match-day numbers join the active snapshot.
      db.insert(schema.gamePlayers).select(sql`
        SELECT NULL, p.user_id, a.game_id, p.id, p.name, p.number, p.is_goalkeeper
        FROM team_players p
        JOIN active_game a ON a.user_id = p.user_id AND a.home_team_id = p.team_id
        WHERE p.user_id = ${userId} AND changes() > 0
          AND p.client_id IN ${items.map((item) => item.id)}
          AND EXISTS (
            SELECT 1 FROM game_players g
            WHERE g.user_id = ${userId} AND g.game_id = a.game_id
          )
          AND NOT EXISTS (
            SELECT 1 FROM game_players g
            WHERE g.user_id = ${userId} AND g.game_id = a.game_id AND g.number = p.number
          )
      `),
    ]);
    if (!inserted.length) throw numberConflict();
    return c.json(items);
  })
  .delete("/", zValidator("json", idsSchema), async (c) => {
    const ids = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();

    if (ids.length === 0) return c.body(null, 204);

    const targetedPlayers = await db
      .select({ id: schema.teamPlayers.id })
      .from(schema.teamPlayers)
      .where(
        and(
          eq(schema.teamPlayers.userId, userId),
          inArray(schema.teamPlayers.clientId, ids),
          isNull(schema.teamPlayers.archivedAt),
        ),
      );

    if (targetedPlayers.length === 0) return c.body(null, 204);

    const targetedIds = targetedPlayers.map((player) => player.id);
    const archivedAt = new Date().toISOString();

    await db.batch([
      db
        .delete(schema.quickSubPairs)
        .where(
          and(
            eq(schema.quickSubPairs.userId, userId),
            or(
              inArray(schema.quickSubPairs.playerAId, targetedIds),
              inArray(schema.quickSubPairs.playerBId, targetedIds),
            ),
          ),
        ),
      db
        .update(schema.teamPlayers)
        .set({ archivedAt })
        .where(
          and(
            eq(schema.teamPlayers.userId, userId),
            inArray(schema.teamPlayers.id, targetedIds),
            isNull(schema.teamPlayers.archivedAt),
          ),
        ),
    ]);

    return c.body(null, 204);
  });
