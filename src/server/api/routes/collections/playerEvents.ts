import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { MatchClock, MatchHalf } from "@/datamodel";
import {
  type DbPlayerEvent,
  dbRowToMatchClock,
  dbRowToPlayerEvent,
  playerEventToDbRow,
} from "@/db";
import * as schema from "@/db/schema";
import { parseClientId } from "@/lib/clientId";
import {
  formatDisqualifiedPlayerMessage,
  getDisqualifiedParticipant,
} from "@/lib/disqualifiedPlayers";
import { activeHalf, elapsedSeconds } from "@/lib/matchClock";
import type { ApiEnv } from "@/server/api/types";
import { getDb } from "@/server/db";
import { getGamesByClientId } from "@/server/dbClientIds";
import {
  isUniqueConstraintError,
  sqliteErrorText,
} from "@/server/sqliteErrors";
import { idsSchema, playerEventsArraySchema } from "./shared";

function isEndedSuspensionUniqueViolation(error: unknown): boolean {
  return /ended_suspension|suspension_ended_suspension_id/i.test(
    sqliteErrorText(error),
  );
}

/** Largest device clock lead that is corrected instead of rejected. */
const MAX_CLOCK_LEAD_SECONDS = 30;

function resolveStartingPlayerHalf(clock: MatchClock): MatchHalf {
  if (clock.phase === "notStarted") return "firstHalf";
  if (clock.phase === "halftime") return "secondHalf";
  throw new HTTPException(409, {
    message: "The starting lineup can only be set before a half starts",
  });
}

export const playerEventsRoutes = new Hono<ApiEnv>()
  .get("/", async (c) => {
    const { userId } = c.env;
    const db = await getDb();
    const rows = await db
      .select({
        event: schema.playerEvents,
        gameClientId: schema.games.clientId,
      })
      .from(schema.playerEvents)
      .innerJoin(
        schema.games,
        and(
          eq(schema.games.userId, schema.playerEvents.userId),
          eq(schema.games.id, schema.playerEvents.gameId),
        ),
      )
      .where(eq(schema.playerEvents.userId, userId))
      .orderBy(asc(schema.playerEvents.id));

    return c.json(
      rows.map(({ event, gameClientId }) =>
        dbRowToPlayerEvent(event, gameClientId),
      ),
    );
  })
  .post("/", zValidator("json", playerEventsArraySchema), async (c) => {
    const items = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();
    const gameClientIds = [...new Set(items.map((item) => item.game_id))];
    const gamesByClientId = await getGamesByClientId(db, userId, gameClientIds);
    if (gameClientIds.some((id) => !gamesByClientId.has(id))) {
      throw new HTTPException(400, {
        message: "Player events must reference an existing game",
      });
    }

    const gameIds = [
      ...new Set([...gamesByClientId.values()].map((game) => game.id)),
    ];
    const disqualifiedByGameId = new Map<number, Set<number>>();
    if (gameIds.length > 0) {
      const existingRedCards = await db
        .select({
          gameId: schema.playerEvents.gameId,
          player: schema.playerEvents.player,
        })
        .from(schema.playerEvents)
        .where(
          and(
            eq(schema.playerEvents.userId, userId),
            inArray(schema.playerEvents.gameId, gameIds),
            eq(schema.playerEvents.eventType, "redCard"),
          ),
        );
      for (const row of existingRedCards) {
        let disqualified = disqualifiedByGameId.get(row.gameId);
        if (!disqualified) {
          disqualified = new Set<number>();
          disqualifiedByGameId.set(row.gameId, disqualified);
        }
        disqualified.add(row.player);
      }
    }

    for (const item of items) {
      const game = gamesByClientId.get(item.game_id);
      if (!game) continue;
      let disqualified = disqualifiedByGameId.get(game.id);
      if (!disqualified) {
        disqualified = new Set<number>();
        disqualifiedByGameId.set(game.id, disqualified);
      }
      const disqualifiedPlayer = getDisqualifiedParticipant(item, disqualified);
      if (disqualifiedPlayer !== null) {
        throw new HTTPException(409, {
          message: formatDisqualifiedPlayerMessage(disqualifiedPlayer),
        });
      }
      if (item.eventType === "redCard") {
        disqualified.add(item.player);
      }
    }

    const endItems = items.filter(
      (item) => item.eventType === "twoMinuteSuspensionEnded",
    );
    const suspensionIds = [
      ...new Set(endItems.map((item) => item.event.suspensionId)),
    ];
    if (suspensionIds.length > 0) {
      const referencedRows = await db
        .select({
          clientId: schema.playerEvents.clientId,
          player: schema.playerEvents.player,
          gameId: schema.playerEvents.gameId,
          eventType: schema.playerEvents.eventType,
        })
        .from(schema.playerEvents)
        .where(
          and(
            eq(schema.playerEvents.userId, userId),
            inArray(schema.playerEvents.clientId, suspensionIds),
          ),
        );
      const referencedById = new Map(
        referencedRows.map((row) => [row.clientId, row]),
      );
      for (const item of items) {
        if (
          item.eventType !== "twoMinuteSuspension" ||
          referencedById.has(item.id)
        ) {
          continue;
        }
        const game = gamesByClientId.get(item.game_id);
        if (!game) continue;
        referencedById.set(item.id, {
          clientId: item.id,
          player: item.player,
          gameId: game.id,
          eventType: item.eventType,
        });
      }

      for (const item of endItems) {
        const referenced = referencedById.get(item.event.suspensionId);
        const game = gamesByClientId.get(item.game_id);
        if (
          !referenced ||
          !game ||
          referenced.eventType !== "twoMinuteSuspension" ||
          referenced.gameId !== game.id ||
          referenced.player !== item.player
        ) {
          throw new HTTPException(400, {
            message:
              "A suspension-ended event must reference an active suspension in the same game and player",
          });
        }
      }

      const alreadyEndedRows = await db
        .select({
          suspensionId: schema.playerEvents.suspensionEndedSuspensionId,
        })
        .from(schema.playerEvents)
        .where(
          and(
            eq(schema.playerEvents.userId, userId),
            inArray(
              schema.playerEvents.suspensionEndedSuspensionId,
              suspensionIds,
            ),
          ),
        );
      const alreadyEnded = new Set(
        alreadyEndedRows.flatMap((row) =>
          row.suspensionId === null ? [] : [row.suspensionId],
        ),
      );
      if (
        endItems.some((item) => alreadyEnded.has(item.event.suspensionId)) ||
        new Set(endItems.map((item) => item.event.suspensionId)).size !==
          endItems.length
      ) {
        throw new HTTPException(409, {
          message: "That suspension has already been ended",
        });
      }
    }

    const nowMs = Date.now();
    const rows = items.map((item) => {
      const game = gamesByClientId.get(item.game_id);
      if (!game) {
        throw new HTTPException(400, {
          message: "Player events must reference an existing game",
        });
      }
      const clock = dbRowToMatchClock(game);
      if (item.eventType === "startingPlayer") {
        return playerEventToDbRow(
          {
            ...item,
            ellapsed_seconds: 0,
            half: resolveStartingPlayerHalf(clock),
          },
          userId,
          game.id,
        );
      }

      const elapsed = elapsedSeconds(clock, nowMs);
      const half = activeHalf(clock);
      if (!half) {
        throw new HTTPException(400, {
          message: "Cannot create player event: match half is not active",
        });
      }
      // Input and review can span many seconds, so preserve the occurrence time.
      // A fast device clock is clamped to the match clock. Rejecting it would
      // make retries fail for as long as the match stays paused.
      if (item.half !== half)
        throw new HTTPException(409, {
          message: "The recorded half is no longer active",
        });
      const seconds = item.ellapsed_seconds;
      if (
        !Number.isSafeInteger(seconds) ||
        seconds < 0 ||
        seconds > elapsed + MAX_CLOCK_LEAD_SECONDS
      )
        throw new HTTPException(400, {
          message: "Invalid event occurrence time",
        });
      return playerEventToDbRow(
        { ...item, ellapsed_seconds: Math.min(seconds, elapsed) },
        userId,
        game.id,
      );
    });

    let inserted: DbPlayerEvent[];
    try {
      inserted = await db.insert(schema.playerEvents).values(rows).returning();
    } catch (error) {
      if (endItems.length > 0 && isUniqueConstraintError(error)) {
        const racedEndRows = await db
          .select({
            suspensionId: schema.playerEvents.suspensionEndedSuspensionId,
          })
          .from(schema.playerEvents)
          .where(
            and(
              eq(schema.playerEvents.userId, userId),
              inArray(
                schema.playerEvents.suspensionEndedSuspensionId,
                suspensionIds,
              ),
            ),
          );
        const racedEnds = new Set(
          racedEndRows.flatMap((row) =>
            row.suspensionId === null ? [] : [row.suspensionId],
          ),
        );
        if (
          isEndedSuspensionUniqueViolation(error) ||
          endItems.some((item) => racedEnds.has(item.event.suspensionId))
        ) {
          throw new HTTPException(409, {
            message: "That suspension has already been ended",
          });
        }
      }
      throw error;
    }
    const itemsByClientId = new Map(items.map((item) => [item.id, item]));
    return c.json(
      inserted.map((row) => {
        const item = itemsByClientId.get(parseClientId(row.clientId));
        if (!item) throw new Error("Inserted event was not in the request");
        return dbRowToPlayerEvent(row, item.game_id);
      }),
    );
  })
  .delete("/", zValidator("json", idsSchema), async (c) => {
    const ids = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();
    if (ids.length === 0) return c.body(null, 204);

    const suspensionRows = await db
      .select({ clientId: schema.playerEvents.clientId })
      .from(schema.playerEvents)
      .where(
        and(
          eq(schema.playerEvents.userId, userId),
          inArray(schema.playerEvents.clientId, ids),
          eq(schema.playerEvents.eventType, "twoMinuteSuspension"),
        ),
      );
    const suspensionIds = suspensionRows.map((row) => row.clientId);
    const deleteRequestedEvents = db
      .delete(schema.playerEvents)
      .where(
        and(
          eq(schema.playerEvents.userId, userId),
          inArray(schema.playerEvents.clientId, ids),
        ),
      );
    if (suspensionIds.length > 0) {
      await db.batch([
        db
          .delete(schema.playerEvents)
          .where(
            and(
              eq(schema.playerEvents.userId, userId),
              inArray(
                schema.playerEvents.suspensionEndedSuspensionId,
                suspensionIds,
              ),
            ),
          ),
        deleteRequestedEvents,
      ]);
    } else {
      await deleteRequestedEvents;
    }
    return c.body(null, 204);
  });
