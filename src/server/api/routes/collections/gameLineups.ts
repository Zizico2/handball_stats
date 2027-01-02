import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import z from "zod";
import {
  type ClientId,
  clientIdSchema,
  type GameLineup,
  type MatchClock,
  type MatchHalf,
  matchHalfSchema,
  putGameLineupBodySchema,
} from "@/datamodel";
import { dbRowToMatchClock } from "@/db";
import * as schema from "@/db/schema";
import { parseClientId } from "@/lib/clientId";
import {
  DISQUALIFICATION_SUSPENSION_COUNT,
  formatDisqualifiedPlayerMessage,
} from "@/lib/disqualifiedPlayers";
import type { ApiEnv } from "@/server/api/types";
import { getDb } from "@/server/db";
import { getGamesByClientId } from "@/server/dbClientIds";

const lineupParam = zValidator(
  "param",
  z.object({
    gameId: clientIdSchema,
    half: matchHalfSchema,
  }),
);

function assertHalfAllowsLineupEdit(clock: MatchClock, half: MatchHalf) {
  const allowed =
    (half === "firstHalf" && clock.phase === "notStarted") ||
    (half === "secondHalf" && clock.phase === "halftime");
  if (!allowed) {
    throw new HTTPException(409, {
      message: "The starting lineup can only be set before a half starts",
    });
  }
}

export const gameLineupsRoutes = new Hono<ApiEnv>()
  .get("/", async (c) => {
    const { userId } = c.env;
    const db = await getDb();
    const rows = await db
      .select({
        gameClientId: schema.games.clientId,
        half: schema.gameLineups.half,
        playerClientId: schema.teamPlayers.clientId,
      })
      .from(schema.gameLineups)
      .innerJoin(
        schema.games,
        and(
          eq(schema.games.userId, schema.gameLineups.userId),
          eq(schema.games.id, schema.gameLineups.gameId),
        ),
      )
      .innerJoin(
        schema.teamPlayers,
        and(
          eq(schema.teamPlayers.userId, schema.gameLineups.userId),
          eq(schema.teamPlayers.id, schema.gameLineups.playerId),
        ),
      )
      .where(eq(schema.gameLineups.userId, userId))
      .orderBy(asc(schema.gameLineups.id));

    const grouped = new Map<string, GameLineup>();
    for (const row of rows) {
      const gameId = parseClientId(row.gameClientId);
      const key = `${gameId}:${row.half}`;
      let entry = grouped.get(key);
      if (!entry) {
        entry = { gameId, half: row.half, playerIds: [] };
        grouped.set(key, entry);
      }
      entry.playerIds.push(parseClientId(row.playerClientId));
    }

    return c.json([...grouped.values()]);
  })
  .put(
    "/:gameId/:half",
    lineupParam,
    zValidator("json", putGameLineupBodySchema),
    async (c) => {
      const { gameId: gameClientId, half } = c.req.valid("param");
      const { playerIds } = c.req.valid("json");
      const { userId } = c.env;
      const db = await getDb();

      const uniquePlayerIds = [...new Set(playerIds)];
      if (uniquePlayerIds.length !== playerIds.length) {
        throw new HTTPException(400, {
          message: "Starting lineup cannot contain duplicate players",
        });
      }

      const gamesByClientId = await getGamesByClientId(db, userId, [
        gameClientId,
      ]);
      const game = gamesByClientId.get(gameClientId);
      if (!game) {
        throw new HTTPException(404, { message: "Game not found" });
      }

      const clock = dbRowToMatchClock(game);
      assertHalfAllowsLineupEdit(clock, half);

      const rosterRows = await db
        .select({
          internalId: schema.gamePlayers.teamPlayerId,
          number: schema.gamePlayers.number,
          clientId: schema.teamPlayers.clientId,
        })
        .from(schema.gamePlayers)
        .innerJoin(
          schema.teamPlayers,
          and(
            eq(schema.teamPlayers.userId, schema.gamePlayers.userId),
            eq(schema.teamPlayers.id, schema.gamePlayers.teamPlayerId),
          ),
        )
        .where(
          and(
            eq(schema.gamePlayers.userId, userId),
            eq(schema.gamePlayers.gameId, game.id),
          ),
        );

      const rosterByClientId = new Map<
        ClientId,
        { internalId: number; number: number }
      >(
        rosterRows.map((row) => [
          parseClientId(row.clientId),
          { internalId: row.internalId, number: row.number },
        ]),
      );

      const internalPlayerIds: number[] = [];
      for (const playerId of uniquePlayerIds) {
        const entry = rosterByClientId.get(playerId);
        if (!entry) {
          throw new HTTPException(400, {
            message: "Starting lineup references a player not on match roster",
          });
        }
        internalPlayerIds.push(entry.internalId);
      }

      if (uniquePlayerIds.length > 0) {
        const sanctions = await db
          .select({
            eventType: schema.gameEvents.eventType,
            playerClientId: schema.teamPlayers.clientId,
          })
          .from(schema.gameEvents)
          .innerJoin(
            schema.teamPlayers,
            and(
              eq(schema.teamPlayers.userId, schema.gameEvents.userId),
              eq(schema.teamPlayers.id, schema.gameEvents.playerId),
            ),
          )
          .where(
            and(
              eq(schema.gameEvents.userId, userId),
              eq(schema.gameEvents.gameId, game.id),
              inArray(schema.gameEvents.eventType, [
                "redCard",
                "twoMinuteSuspension",
              ]),
            ),
          );

        const disqualified = new Set<ClientId>();
        const suspensionCounts = new Map<ClientId, number>();
        for (const row of sanctions) {
          const playerClientId = parseClientId(row.playerClientId);
          if (row.eventType === "redCard") {
            disqualified.add(playerClientId);
          } else {
            const nextCount = (suspensionCounts.get(playerClientId) ?? 0) + 1;
            suspensionCounts.set(playerClientId, nextCount);
            if (nextCount >= DISQUALIFICATION_SUSPENSION_COUNT) {
              disqualified.add(playerClientId);
            }
          }
        }

        for (const playerId of uniquePlayerIds) {
          if (disqualified.has(playerId)) {
            const number = rosterByClientId.get(playerId)?.number;
            throw new HTTPException(409, {
              message:
                number !== undefined
                  ? formatDisqualifiedPlayerMessage(number)
                  : "Player is disqualified with a red card",
            });
          }
        }
      }

      const deleteExisting = db
        .delete(schema.gameLineups)
        .where(
          and(
            eq(schema.gameLineups.userId, userId),
            eq(schema.gameLineups.gameId, game.id),
            eq(schema.gameLineups.half, half),
          ),
        );

      if (internalPlayerIds.length > 0) {
        await db.batch([
          deleteExisting,
          db.insert(schema.gameLineups).values(
            internalPlayerIds.map((playerId) => ({
              userId,
              gameId: game.id,
              half,
              playerId,
            })),
          ),
        ]);
      } else {
        await deleteExisting;
      }

      return c.json({
        gameId: gameClientId,
        half,
        playerIds: uniquePlayerIds,
      } satisfies GameLineup);
    },
  );
