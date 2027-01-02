import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, getColumns, isNull, notExists, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  clientIdSchema,
  scoreCommandSchema,
  startGameBodySchema,
} from "@/datamodel";
import { dbRowToGame, gameToDbRow } from "@/db";
import * as schema from "@/db/schema";
import { parseClientId } from "@/lib/clientId";
import type { ApiEnv } from "@/server/api/types";
import { getDb } from "@/server/db";
import { getTeamsByClientId } from "@/server/dbClientIds";
import { recordScore } from "@/server/score";
import {
  StartGameConflictError,
  StartGameRosterTooSmallError,
  StartGameTeamNotFoundError,
  startGame,
} from "@/server/startGame";
import { gamesArraySchema } from "./shared";

export const gamesRoutes = new Hono<ApiEnv>()
  .get("/", async (c) => {
    const { userId } = c.env;
    const db = await getDb();
    const rows = await db
      .select({ game: schema.games, teamClientId: schema.teams.clientId })
      .from(schema.games)
      .innerJoin(
        schema.teams,
        and(
          eq(schema.teams.userId, schema.games.userId),
          eq(schema.teams.id, schema.games.homeTeamId),
        ),
      )
      .where(eq(schema.games.userId, userId));

    return c.json(
      rows.map(({ game, teamClientId }) => dbRowToGame(game, teamClientId)),
    );
  })
  .post("/", zValidator("json", gamesArraySchema), async (c) => {
    const items = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();
    const teamsByClientId = await getTeamsByClientId(
      db,
      userId,
      items.map((item) => item.homeTeamId),
    );
    if (items.some((item) => !teamsByClientId.has(item.homeTeamId))) {
      throw new HTTPException(400, {
        message: "Games must reference an existing team",
      });
    }
    const inserted = await db
      .insert(schema.games)
      .values(
        items.map((item) => {
          const team = teamsByClientId.get(item.homeTeamId);
          if (!team) throw new Error("Validated team was not resolved");
          return gameToDbRow(item, userId, team.id);
        }),
      )
      .returning();
    for (const row of inserted) {
      await db
        .insert(schema.gamePlayers)
        .select((qb) =>
          qb
            .select({
              userId: schema.teamPlayers.userId,
              gameId: sql<number>`${row.id}`.as("game_id"),
              teamPlayerId: schema.teamPlayers.id,
              name: schema.teamPlayers.name,
              number: schema.teamPlayers.number,
              isGoalkeeper: schema.teamPlayers.isGoalkeeper,
            })
            .from(schema.teamPlayers)
            .where(
              and(
                eq(schema.teamPlayers.userId, userId),
                eq(schema.teamPlayers.teamId, row.homeTeamId),
                isNull(schema.teamPlayers.archivedAt),
              ),
            )
            .orderBy(
              asc(schema.teamPlayers.number),
              asc(schema.teamPlayers.id),
            ),
        )
        .onConflictDoNothing();
    }
    const itemsByClientId = new Map(items.map((item) => [item.id, item]));

    return c.json(
      inserted.map((row) => {
        const item = itemsByClientId.get(parseClientId(row.clientId));
        if (!item) throw new Error("Inserted game was not in the request");
        return dbRowToGame(row, item.homeTeamId);
      }),
    );
  })
  .post("/:gameId/score", zValidator("json", scoreCommandSchema), async (c) => {
    const id = clientIdSchema.safeParse(c.req.param("gameId"));
    if (!id.success) throw new HTTPException(400);
    const saved = await recordScore(
      await getDb(),
      c.env.userId,
      id.data,
      c.req.valid("json"),
    );
    if (!saved)
      throw new HTTPException(409, { message: "Score or match phase changed" });
    return c.json({ saved });
  })
  .post("/start", zValidator("json", startGameBodySchema), async (c) => {
    const body = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();

    try {
      const result = await startGame(db, userId, body);
      return c.json(result);
    } catch (error) {
      if (error instanceof StartGameConflictError) {
        throw new HTTPException(409, { message: error.message });
      }
      if (error instanceof StartGameTeamNotFoundError) {
        throw new HTTPException(404, { message: error.message });
      }
      if (error instanceof StartGameRosterTooSmallError) {
        throw new HTTPException(400, { message: error.message });
      }
      throw error;
    }
  })
  .put("/", zValidator("json", gamesArraySchema), async (c) => {
    const items = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();

    if (items.length === 0) {
      return c.json([]);
    }

    const gameColumns = getColumns(schema.games);
    const teamsByClientId = await getTeamsByClientId(
      db,
      userId,
      items.map((item) => item.homeTeamId),
    );
    if (items.some((item) => !teamsByClientId.has(item.homeTeamId))) {
      throw new HTTPException(400, {
        message: "Games must reference an existing team",
      });
    }
    const rows = items.map((item) => {
      const team = teamsByClientId.get(item.homeTeamId);
      if (!team) throw new Error("Validated team was not resolved");
      return gameToDbRow(item, userId, team.id);
    });
    const inserted = await db
      .insert(schema.games)
      .values(rows)
      .onConflictDoUpdate({
        target: [schema.games.userId, schema.games.clientId],
        set: {
          homeTeamId: sql.raw(`excluded.${gameColumns.homeTeamId.name}`),
          opponentName: sql.raw(`excluded.${gameColumns.opponentName.name}`),
          isHome: sql.raw(`excluded.${gameColumns.isHome.name}`),
          halfDurationMinutes: sql.raw(
            `excluded.${gameColumns.halfDurationMinutes.name}`,
          ),
          matchMode: sql.raw(`excluded.${gameColumns.matchMode.name}`),
          createdAt: sql.raw(`excluded.${gameColumns.createdAt.name}`),
        },
      })
      .returning();

    for (const row of inserted) {
      await db
        .insert(schema.gamePlayers)
        .select((qb) =>
          qb
            .select({
              userId: schema.teamPlayers.userId,
              gameId: sql<number>`${row.id}`.as("game_id"),
              teamPlayerId: schema.teamPlayers.id,
              name: schema.teamPlayers.name,
              number: schema.teamPlayers.number,
              isGoalkeeper: schema.teamPlayers.isGoalkeeper,
            })
            .from(schema.teamPlayers)
            .where(
              and(
                eq(schema.teamPlayers.userId, userId),
                eq(schema.teamPlayers.teamId, row.homeTeamId),
                // Updating metadata must never re-add players left off the squad.
                notExists(
                  db
                    .select({ id: schema.gamePlayers.id })
                    .from(schema.gamePlayers)
                    .where(
                      and(
                        eq(schema.gamePlayers.userId, userId),
                        eq(schema.gamePlayers.gameId, row.id),
                      ),
                    ),
                ),
                isNull(schema.teamPlayers.archivedAt),
              ),
            )
            .orderBy(
              asc(schema.teamPlayers.number),
              asc(schema.teamPlayers.id),
            ),
        )
        .onConflictDoNothing();
    }

    const itemsByClientId = new Map(items.map((item) => [item.id, item]));
    return c.json(
      inserted.map((row) => {
        const item = itemsByClientId.get(parseClientId(row.clientId));
        if (!item) throw new Error("Upserted game was not in the request");
        return dbRowToGame(row, item.homeTeamId);
      }),
    );
  });
