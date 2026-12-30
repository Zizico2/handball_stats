import { zValidator } from "@hono/zod-validator";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { dbRowToTeamPlayer, teamPlayerToDbRow } from "@/db";
import * as schema from "@/db/schema";
import { parseClientId } from "@/lib/clientId";
import type { ApiEnv } from "@/server/api/types";
import { getDb } from "@/server/db";
import { getTeamsByClientId } from "@/server/dbClientIds";
import { idsSchema, teamPlayersArraySchema } from "./shared";

export const teamPlayersRoutes = new Hono<ApiEnv>()
  .get("/", async (c) => {
    const { userId } = c.env;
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
          isNull(schema.teamPlayers.archivedAt),
        ),
      );

    return c.json(
      rows.map(({ player, teamClientId }) =>
        dbRowToTeamPlayer(player, teamClientId),
      ),
    );
  })
  .post("/", zValidator("json", teamPlayersArraySchema), async (c) => {
    const items = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();
    const teamsByClientId = await getTeamsByClientId(
      db,
      userId,
      items.map((item) => item.teamId),
    );

    if (items.some((item) => !teamsByClientId.has(item.teamId))) {
      throw new HTTPException(400, {
        message: "Team players must reference an existing team",
      });
    }

    const inserted = await db
      .insert(schema.teamPlayers)
      .values(
        items.map((item) => {
          const team = teamsByClientId.get(item.teamId);
          if (!team) throw new Error("Validated team was not resolved");
          return teamPlayerToDbRow(item, userId, team.id);
        }),
      )
      .returning();

    // If an active game exists for this team, include newly added players whose
    // shirt numbers are not already taken in that match's snapshot (e.g. late
    // arrivals), without overwriting a previously removed player's number.
    const active = await db
      .select({
        gameId: schema.activeGame.gameId,
        homeTeamId: schema.activeGame.homeTeamId,
      })
      .from(schema.activeGame)
      .where(eq(schema.activeGame.userId, userId))
      .get();

    if (active) {
      const additionsForActiveTeam = inserted.filter(
        (row) => row.teamId === active.homeTeamId,
      );
      if (additionsForActiveTeam.length > 0) {
        const existingSnapshot = await db
          .select({ number: schema.gamePlayers.number })
          .from(schema.gamePlayers)
          .where(
            and(
              eq(schema.gamePlayers.userId, userId),
              eq(schema.gamePlayers.gameId, active.gameId),
            ),
          );
        if (existingSnapshot.length > 0) {
          const takenNumbers = new Set(
            existingSnapshot.map((row) => row.number),
          );
          const newGamePlayers = additionsForActiveTeam
            .filter((row) => !takenNumbers.has(row.number))
            .map((row) => {
              takenNumbers.add(row.number);
              return {
                userId,
                gameId: active.gameId,
                teamPlayerId: row.id,
                teamPlayerClientId: row.clientId,
                name: row.name,
                number: row.number,
              };
            });
          if (newGamePlayers.length > 0) {
            await db.insert(schema.gamePlayers).values(newGamePlayers);
          }
        }
      }
    }

    const itemsByClientId = new Map(items.map((item) => [item.id, item]));

    return c.json(
      inserted.map((row) => {
        const item = itemsByClientId.get(parseClientId(row.clientId));
        if (!item) throw new Error("Inserted player was not in the request");
        return dbRowToTeamPlayer(row, item.teamId);
      }),
    );
  })
  .delete("/", zValidator("json", idsSchema), async (c) => {
    const ids = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();

    if (ids.length === 0) return c.body(null, 204);

    const targetedPlayers = await db
      .select({
        id: schema.teamPlayers.id,
        teamId: schema.teamPlayers.teamId,
        number: schema.teamPlayers.number,
      })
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
    const pairReferences = targetedPlayers.map((player) =>
      and(
        eq(schema.quickSubPairs.teamId, player.teamId),
        or(
          eq(schema.quickSubPairs.playerAId, player.id),
          eq(schema.quickSubPairs.playerBId, player.id),
          and(
            isNull(schema.quickSubPairs.playerAId),
            eq(schema.quickSubPairs.playerNumberA, player.number),
          ),
          and(
            isNull(schema.quickSubPairs.playerBId),
            eq(schema.quickSubPairs.playerNumberB, player.number),
          ),
        ),
      ),
    );
    const archivedAt = new Date().toISOString();

    await db.batch([
      db
        .delete(schema.quickSubPairs)
        .where(
          and(eq(schema.quickSubPairs.userId, userId), or(...pairReferences)),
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
