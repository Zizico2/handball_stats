import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { dbRowToGamePlayer } from "@/db";
import * as schema from "@/db/schema";
import type { ApiEnv } from "@/server/api/types";
import { getDb } from "@/server/db";

export const gamePlayersRoutes = new Hono<ApiEnv>().get("/", async (c) => {
  const { userId } = c.env;
  const db = await getDb();
  const rows = await db
    .select({
      player: schema.gamePlayers,
      gameClientId: schema.games.clientId,
      playerClientId: schema.teamPlayers.clientId,
    })
    .from(schema.gamePlayers)
    .innerJoin(
      schema.games,
      and(
        eq(schema.games.userId, schema.gamePlayers.userId),
        eq(schema.games.id, schema.gamePlayers.gameId),
      ),
    )
    .innerJoin(
      schema.teamPlayers,
      and(
        eq(schema.teamPlayers.userId, schema.gamePlayers.userId),
        eq(schema.teamPlayers.id, schema.gamePlayers.teamPlayerId),
      ),
    )
    .where(eq(schema.gamePlayers.userId, userId))
    .orderBy(asc(schema.gamePlayers.number), asc(schema.gamePlayers.id));

  return c.json(
    rows.map(({ player, gameClientId, playerClientId }) =>
      dbRowToGamePlayer(player, gameClientId, playerClientId),
    ),
  );
});
