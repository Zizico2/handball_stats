import { zValidator } from "@hono/zod-validator";
import { eq, getColumns, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { activeGameToDbRow, dbRowToActiveGame } from "@/db";
import * as schema from "@/db/schema";
import type { ApiEnv } from "@/server/api/types";
import { getDb } from "@/server/db";
import { getGamesByClientId, getTeamsByClientId } from "@/server/dbClientIds";
import { loadActiveGame } from "@/server/matchClock";
import { activeGameArraySchema, activeGameIdsSchema } from "./shared";

export const activeGameRoutes = new Hono<ApiEnv>()
  .get("/", async (c) => {
    const { userId } = c.env;
    const db = await getDb();
    return c.json({
      serverNowMs: Date.now(),
      activeGame: await loadActiveGame(db, userId),
    });
  })
  .put("/", zValidator("json", activeGameArraySchema), async (c) => {
    const items = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();

    if (items.length === 0) return c.json([]);

    const gamesByClientId = await getGamesByClientId(
      db,
      userId,
      items.map((item) => item.gameId),
    );
    const teamsByClientId = await getTeamsByClientId(
      db,
      userId,
      items.map((item) => item.homeTeamId),
    );
    const resolvedItems = items.map((item) => {
      const game = gamesByClientId.get(item.gameId);
      const team = teamsByClientId.get(item.homeTeamId);
      if (!game || !team || game.homeTeamId !== team.id) {
        throw new HTTPException(400, {
          message: "Active game must reference an existing game and its team",
        });
      }
      return { item, game, team };
    });

    const columns = getColumns(schema.activeGame);
    const rows = resolvedItems.map(({ game, team }) =>
      activeGameToDbRow(userId, game.id, team.id),
    );
    await db
      .insert(schema.activeGame)
      .values(rows)
      .onConflictDoUpdate({
        target: schema.activeGame.userId,
        set: {
          gameId: sql.raw(`excluded.${columns.gameId.name}`),
          homeTeamId: sql.raw(`excluded.${columns.homeTeamId.name}`),
        },
      });

    return c.json(
      resolvedItems.map(({ item, game }) =>
        dbRowToActiveGame(game, item.homeTeamId),
      ),
    );
  })
  .delete("/", zValidator("json", activeGameIdsSchema), async (c) => {
    const ids = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();

    if (!ids.includes(1)) return c.body(null, 204);

    await db
      .delete(schema.activeGame)
      .where(eq(schema.activeGame.userId, userId));

    return c.body(null, 204);
  });
