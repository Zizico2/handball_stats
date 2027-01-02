import { zValidator } from "@hono/zod-validator";
import {
  and,
  asc,
  eq,
  inArray,
  ne,
  notExists,
  notInArray,
  sql,
} from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import z from "zod";
import {
  type ClientId,
  clientIdSchema,
  patchPlayerEventBodySchema,
} from "@/datamodel";
import {
  type AppDb,
  type DbGameEvent,
  dbRowToGameEvent,
  dbRowToMatchClock,
  type GameEventResolvedIds,
  playerEventToDbRow,
} from "@/db";
import * as schema from "@/db/schema";
import { parseClientId } from "@/lib/clientId";
import {
  DISQUALIFICATION_SUSPENSION_COUNT,
  formatDisqualifiedPlayerMessage,
  getDisqualifiedParticipantId,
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

async function loadTeamPlayerClientIds(
  db: AppDb,
  userId: string,
  internalIds: number[],
): Promise<Map<number, ClientId>> {
  const uniqueIds = [...new Set(internalIds)];
  if (uniqueIds.length === 0) return new Map();

  const rows = await db
    .select({
      id: schema.teamPlayers.id,
      clientId: schema.teamPlayers.clientId,
    })
    .from(schema.teamPlayers)
    .where(
      and(
        eq(schema.teamPlayers.userId, userId),
        inArray(schema.teamPlayers.id, uniqueIds),
      ),
    );

  return new Map(rows.map((row) => [row.id, parseClientId(row.clientId)]));
}

interface GameRosterEntry {
  internalId: number;
  number: number;
}

async function loadGameRosterInternalIds(
  db: AppDb,
  userId: string,
  gameIds: number[],
): Promise<Map<number, Map<ClientId, GameRosterEntry>>> {
  const lookups = new Map<number, Map<ClientId, GameRosterEntry>>();
  if (gameIds.length === 0) return lookups;

  const rows = await db
    .select({
      gameId: schema.gamePlayers.gameId,
      teamPlayerId: schema.gamePlayers.teamPlayerId,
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
        inArray(schema.gamePlayers.gameId, gameIds),
      ),
    );

  for (const row of rows) {
    let byClientId = lookups.get(row.gameId);
    if (!byClientId) {
      byClientId = new Map();
      lookups.set(row.gameId, byClientId);
    }
    byClientId.set(parseClientId(row.clientId), {
      internalId: row.teamPlayerId,
      number: row.number,
    });
  }

  return lookups;
}

function requireGamePlayerEntry(
  roster: Map<ClientId, GameRosterEntry> | undefined,
  playerClientId: ClientId,
): GameRosterEntry {
  const entry = roster?.get(playerClientId);
  if (entry === undefined) {
    throw new HTTPException(400, {
      message: "Player event references a player not on the match roster",
    });
  }
  return entry;
}

const eventParam = zValidator("param", z.object({ id: clientIdSchema }));

export const gameEventsRoutes = new Hono<ApiEnv>()
  .get("/", async (c) => {
    const { userId } = c.env;
    const db = await getDb();
    const rows = await db
      .select({
        event: schema.gameEvents,
        gameClientId: schema.games.clientId,
      })
      .from(schema.gameEvents)
      .innerJoin(
        schema.games,
        and(
          eq(schema.games.userId, schema.gameEvents.userId),
          eq(schema.games.id, schema.gameEvents.gameId),
        ),
      )
      .where(eq(schema.gameEvents.userId, userId))
      .orderBy(asc(schema.gameEvents.id));

    const referencedInternalIds = rows.flatMap(({ event }) => [
      ...(event.playerId === null ? [] : [event.playerId]),
      ...(event.substitutionPlayerInId === null
        ? []
        : [event.substitutionPlayerInId]),
      ...(event.suspensionServedById === null
        ? []
        : [event.suspensionServedById]),
    ]);
    const clientIdsByInternalId = await loadTeamPlayerClientIds(
      db,
      userId,
      referencedInternalIds,
    );

    return c.json(
      rows.map(({ event, gameClientId }) => {
        if (
          event.eventType === "opponentGoal" ||
          event.eventType === "scoreAdjustment"
        ) {
          return dbRowToGameEvent(event, gameClientId);
        }
        const playerId =
          event.playerId === null
            ? undefined
            : clientIdsByInternalId.get(event.playerId);
        if (!playerId) {
          throw new Error("Game event references a missing team player");
        }
        return dbRowToGameEvent(event, gameClientId, {
          playerId,
          playerInId:
            event.substitutionPlayerInId === null
              ? null
              : (clientIdsByInternalId.get(event.substitutionPlayerInId) ??
                null),
          servedById:
            event.suspensionServedById === null
              ? null
              : (clientIdsByInternalId.get(event.suspensionServedById) ?? null),
        });
      }),
    );
  })
  .post("/", zValidator("json", playerEventsArraySchema), async (c) => {
    const items = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();
    const gameClientIds = [...new Set(items.map((item) => item.gameId))];
    const gamesByClientId = await getGamesByClientId(db, userId, gameClientIds);
    if (gameClientIds.some((id) => !gamesByClientId.has(id))) {
      throw new HTTPException(400, {
        message: "Player events must reference an existing game",
      });
    }

    const gameIds = [
      ...new Set([...gamesByClientId.values()].map((game) => game.id)),
    ];
    const rosterByGameId = await loadGameRosterInternalIds(db, userId, gameIds);

    const disqualifiedByGameId = new Map<number, Set<ClientId>>();
    const suspensionCountsByGameId = new Map<number, Map<ClientId, number>>();
    if (gameIds.length > 0) {
      const existingSanctions = await db
        .select({
          gameId: schema.gameEvents.gameId,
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
            inArray(schema.gameEvents.gameId, gameIds),
            inArray(schema.gameEvents.eventType, [
              "redCard",
              "twoMinuteSuspension",
            ]),
          ),
        );
      for (const row of existingSanctions) {
        let disqualified = disqualifiedByGameId.get(row.gameId);
        if (!disqualified) {
          disqualified = new Set<ClientId>();
          disqualifiedByGameId.set(row.gameId, disqualified);
        }
        const playerClientId = parseClientId(row.playerClientId);
        if (row.eventType === "redCard") {
          disqualified.add(playerClientId);
        } else {
          let counts = suspensionCountsByGameId.get(row.gameId);
          if (!counts) {
            counts = new Map<ClientId, number>();
            suspensionCountsByGameId.set(row.gameId, counts);
          }
          const nextCount = (counts.get(playerClientId) ?? 0) + 1;
          counts.set(playerClientId, nextCount);
          if (nextCount >= DISQUALIFICATION_SUSPENSION_COUNT) {
            disqualified.add(playerClientId);
          }
        }
      }
    }

    const resolvedPlayerIdsByEvent = new Map<
      ClientId,
      {
        internal: {
          playerId: number;
          substitutionPlayerInId: number | null;
          suspensionServedById: number | null;
        };
        external: GameEventResolvedIds;
      }
    >();

    for (const item of items) {
      const game = gamesByClientId.get(item.gameId);
      if (!game) {
        throw new HTTPException(400, {
          message: "Player events must reference an existing game",
        });
      }
      const roster = rosterByGameId.get(game.id);
      const actor = requireGamePlayerEntry(roster, item.playerId);
      const subIn =
        item.eventType === "substitution"
          ? requireGamePlayerEntry(roster, item.event.playerInId)
          : null;
      const servedBy =
        item.eventType === "twoMinuteSuspension"
          ? requireGamePlayerEntry(roster, item.event.servedById)
          : null;

      let disqualified = disqualifiedByGameId.get(game.id);
      if (!disqualified) {
        disqualified = new Set<ClientId>();
        disqualifiedByGameId.set(game.id, disqualified);
      }
      const disqualifiedPlayerId = getDisqualifiedParticipantId(
        item,
        disqualified,
      );
      if (disqualifiedPlayerId !== null) {
        const number = roster?.get(disqualifiedPlayerId)?.number;
        throw new HTTPException(409, {
          message:
            number !== undefined
              ? formatDisqualifiedPlayerMessage(number)
              : "Player is disqualified with a red card",
        });
      }
      if (item.eventType === "redCard") {
        disqualified.add(item.playerId);
      } else if (item.eventType === "twoMinuteSuspension") {
        let counts = suspensionCountsByGameId.get(game.id);
        if (!counts) {
          counts = new Map<ClientId, number>();
          suspensionCountsByGameId.set(game.id, counts);
        }
        const nextCount = (counts.get(item.playerId) ?? 0) + 1;
        counts.set(item.playerId, nextCount);
        if (nextCount >= DISQUALIFICATION_SUSPENSION_COUNT) {
          disqualified.add(item.playerId);
        }
      }

      resolvedPlayerIdsByEvent.set(item.id, {
        internal: {
          playerId: actor.internalId,
          substitutionPlayerInId: subIn?.internalId ?? null,
          suspensionServedById: servedBy?.internalId ?? null,
        },
        external: {
          playerId: item.playerId,
          playerInId:
            item.eventType === "substitution" ? item.event.playerInId : null,
          servedById:
            item.eventType === "twoMinuteSuspension"
              ? item.event.servedById
              : null,
        },
      });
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
          clientId: schema.gameEvents.clientId,
          playerId: schema.gameEvents.playerId,
          gameId: schema.gameEvents.gameId,
          eventType: schema.gameEvents.eventType,
        })
        .from(schema.gameEvents)
        .where(
          and(
            eq(schema.gameEvents.userId, userId),
            inArray(schema.gameEvents.clientId, suspensionIds),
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
        const game = gamesByClientId.get(item.gameId);
        const resolved = resolvedPlayerIdsByEvent.get(item.id);
        if (!game || !resolved) continue;
        referencedById.set(item.id, {
          clientId: item.id,
          playerId: resolved.internal.playerId,
          gameId: game.id,
          eventType: item.eventType,
        });
      }

      for (const item of endItems) {
        const referenced = referencedById.get(item.event.suspensionId);
        const game = gamesByClientId.get(item.gameId);
        const resolved = resolvedPlayerIdsByEvent.get(item.id);
        if (
          !referenced ||
          !game ||
          !resolved ||
          referenced.eventType !== "twoMinuteSuspension" ||
          referenced.gameId !== game.id ||
          referenced.playerId !== resolved.internal.playerId
        ) {
          throw new HTTPException(400, {
            message:
              "A suspension-ended event must reference an active suspension in the same game and player",
          });
        }
      }

      const alreadyEndedRows = await db
        .select({
          suspensionId: schema.gameEvents.suspensionEndedSuspensionId,
        })
        .from(schema.gameEvents)
        .where(
          and(
            eq(schema.gameEvents.userId, userId),
            inArray(
              schema.gameEvents.suspensionEndedSuspensionId,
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
      const game = gamesByClientId.get(item.gameId);
      const resolved = resolvedPlayerIdsByEvent.get(item.id);
      if (!game || !resolved) {
        throw new HTTPException(400, {
          message: "Player events must reference an existing game",
        });
      }
      const clock = dbRowToMatchClock(game);
      const elapsed = elapsedSeconds(clock, nowMs);
      const half = activeHalf(clock);
      if (!half) {
        throw new HTTPException(400, {
          message: "Cannot create player event: match half is not active",
        });
      }
      if (item.half !== half)
        throw new HTTPException(409, {
          message: "The recorded half is no longer active",
        });
      const seconds = item.elapsedSeconds;
      if (
        !Number.isSafeInteger(seconds) ||
        seconds < 0 ||
        seconds > elapsed + MAX_CLOCK_LEAD_SECONDS
      )
        throw new HTTPException(400, {
          message: "Invalid event occurrence time",
        });
      return playerEventToDbRow(
        { ...item, elapsedSeconds: Math.min(seconds, elapsed) },
        userId,
        game.id,
        resolved.internal,
      );
    });

    let inserted: DbGameEvent[];
    try {
      inserted = await db.insert(schema.gameEvents).values(rows).returning();
    } catch (error) {
      if (endItems.length > 0 && isUniqueConstraintError(error)) {
        const racedEndRows = await db
          .select({
            suspensionId: schema.gameEvents.suspensionEndedSuspensionId,
          })
          .from(schema.gameEvents)
          .where(
            and(
              eq(schema.gameEvents.userId, userId),
              inArray(
                schema.gameEvents.suspensionEndedSuspensionId,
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
        const eventClientId = parseClientId(row.clientId);
        const item = itemsByClientId.get(eventClientId);
        const resolved = resolvedPlayerIdsByEvent.get(eventClientId);
        if (!item || !resolved) {
          throw new Error("Inserted event was not in the request");
        }
        return dbRowToGameEvent(row, item.gameId, resolved.external);
      }),
    );
  })
  .patch(
    "/:id",
    eventParam,
    zValidator("json", patchPlayerEventBodySchema),
    async (c) => {
      const { id: eventClientId } = c.req.valid("param");
      const body = c.req.valid("json");
      const { userId } = c.env;
      const db = await getDb();

      const existing = await db
        .select({
          event: schema.gameEvents,
          gameClientId: schema.games.clientId,
        })
        .from(schema.gameEvents)
        .innerJoin(
          schema.games,
          and(
            eq(schema.games.userId, schema.gameEvents.userId),
            eq(schema.games.id, schema.gameEvents.gameId),
          ),
        )
        .where(
          and(
            eq(schema.gameEvents.userId, userId),
            eq(schema.gameEvents.clientId, eventClientId),
          ),
        )
        .get();

      if (!existing) {
        throw new HTTPException(409, {
          message: "That event was already removed",
        });
      }

      if (existing.event.eventType !== body.eventType) {
        throw new HTTPException(400, {
          message: "Cannot change the event type of a recorded event",
        });
      }

      const gameId = existing.event.gameId;
      const rosterByGameId = await loadGameRosterInternalIds(db, userId, [
        gameId,
      ]);
      const roster = rosterByGameId.get(gameId);
      const actor = requireGamePlayerEntry(roster, body.playerId);
      const subIn =
        body.eventType === "substitution"
          ? requireGamePlayerEntry(roster, body.event.playerInId)
          : null;
      const servedBy =
        body.eventType === "twoMinuteSuspension"
          ? requireGamePlayerEntry(roster, body.event.servedById)
          : null;

      if (
        body.eventType === "twoMinuteSuspension" &&
        actor.internalId !== existing.event.playerId
      ) {
        const endedRef = await db
          .select({ id: schema.gameEvents.id })
          .from(schema.gameEvents)
          .where(
            and(
              eq(schema.gameEvents.userId, userId),
              eq(schema.gameEvents.suspensionEndedSuspensionId, eventClientId),
            ),
          )
          .get();
        if (endedRef) {
          throw new HTTPException(409, {
            message: "Cannot change player after suspension has ended",
          });
        }
      }

      const otherSanctions = await db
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
            eq(schema.gameEvents.gameId, gameId),
            ne(schema.gameEvents.id, existing.event.id),
            inArray(schema.gameEvents.eventType, [
              "redCard",
              "twoMinuteSuspension",
            ]),
          ),
        );

      const disqualified = new Set<ClientId>();
      const suspensionCounts = new Map<ClientId, number>();
      for (const row of otherSanctions) {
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

      const disqualifiedPlayerId = getDisqualifiedParticipantId(
        body,
        disqualified,
      );
      if (disqualifiedPlayerId !== null) {
        const number = roster?.get(disqualifiedPlayerId)?.number;
        throw new HTTPException(409, {
          message:
            number !== undefined
              ? formatDisqualifiedPlayerMessage(number)
              : "Player is disqualified with a red card",
        });
      }

      const removingGoal =
        existing.event.eventType === "shot" &&
        existing.event.shotOutcome === "goal" &&
        body.eventType === "shot" &&
        body.event.outcome !== "goal";

      const { gameEvents } = schema;
      const remainingGoals = db
        .select({ count: sql<number>`count(*)` })
        .from(gameEvents)
        .where(
          and(
            eq(gameEvents.userId, userId),
            eq(gameEvents.gameId, gameId),
            eq(gameEvents.eventType, "shot"),
            eq(gameEvents.shotOutcome, "goal"),
            ne(gameEvents.clientId, eventClientId),
          ),
        );
      const scoreSafe = removingGoal
        ? notExists(
            db
              .select({ gameId: gameEvents.gameId })
              .from(gameEvents)
              .where(
                and(
                  eq(gameEvents.userId, userId),
                  eq(gameEvents.team, "us"),
                  eq(gameEvents.gameId, gameId),
                  eq(gameEvents.eventType, "scoreAdjustment"),
                ),
              )
              .groupBy(gameEvents.gameId)
              .having(
                sql`sum(${gameEvents.scoreDelta}) + (${remainingGoals}) < 0`,
              ),
          )
        : undefined;

      const updateValues: Partial<typeof schema.gameEvents.$inferInsert> = {
        playerId: actor.internalId,
      };
      if (body.eventType === "shot") {
        updateValues.shotOutcome = body.event.outcome;
        updateValues.shotSituation = body.event.situation;
        updateValues.shotZone = body.event.zone;
        updateValues.shotAim = body.event.aim;
      } else if (body.eventType === "substitution" && subIn) {
        updateValues.substitutionPlayerInId = subIn.internalId;
      } else if (body.eventType === "twoMinuteSuspension" && servedBy) {
        updateValues.suspensionServedById = servedBy.internalId;
      }

      const [updated] = await db
        .update(schema.gameEvents)
        .set(updateValues)
        .where(
          and(
            eq(schema.gameEvents.userId, userId),
            eq(schema.gameEvents.clientId, eventClientId),
            scoreSafe,
          ),
        )
        .returning();

      if (!updated) {
        throw new HTTPException(409, {
          message: removingGoal
            ? "Goal or score changed. Check the scoreboard before editing."
            : "That event was already removed",
        });
      }

      return c.json(
        dbRowToGameEvent(updated, existing.gameClientId, {
          playerId: body.playerId,
          playerInId:
            body.eventType === "substitution" ? body.event.playerInId : null,
          servedById:
            body.eventType === "twoMinuteSuspension"
              ? body.event.servedById
              : null,
        }),
      );
    },
  )
  .delete("/", zValidator("json", idsSchema), async (c) => {
    const ids = c.req.valid("json");
    const { userId } = c.env;
    const db = await getDb();
    if (ids.length === 0) return c.body(null, 204);

    const uniqueIds = [...new Set(ids)];
    const existingRows = await db
      .select({
        clientId: schema.gameEvents.clientId,
        gameId: schema.gameEvents.gameId,
        shotOutcome: schema.gameEvents.shotOutcome,
        eventType: schema.gameEvents.eventType,
      })
      .from(schema.gameEvents)
      .where(
        and(
          eq(schema.gameEvents.userId, userId),
          inArray(schema.gameEvents.clientId, uniqueIds),
        ),
      );
    if (existingRows.length < uniqueIds.length) {
      throw new HTTPException(409, {
        message: "That event was already removed",
      });
    }

    const suspensionIds = existingRows
      .filter((row) => row.eventType === "twoMinuteSuspension")
      .map((row) => row.clientId);

    const affectedGames = existingRows
      .filter((row) => row.shotOutcome === "goal")
      .map((row) => row.gameId);

    const { gameEvents } = schema;
    const remainingGoals = db
      .select({ count: sql<number>`count(*)` })
      .from(gameEvents)
      .where(
        and(
          eq(gameEvents.userId, userId),
          eq(gameEvents.gameId, sql.raw("`score_adj`.`game_id`")),
          eq(gameEvents.eventType, "shot"),
          eq(gameEvents.shotOutcome, "goal"),
          notInArray(gameEvents.clientId, uniqueIds),
        ),
      );
    const scoreSafe = affectedGames.length
      ? notExists(
          sql`(
            SELECT score_adj.game_id
            FROM game_events AS score_adj
            WHERE score_adj.user_id = ${userId}
              AND score_adj.team = 'us'
              AND score_adj.event_type = 'scoreAdjustment'
              AND score_adj.game_id IN (${sql.join(affectedGames, sql`, `)})
            GROUP BY score_adj.game_id
            HAVING sum(score_adj.score_delta) + (${remainingGoals}) < 0
          )`,
        )
      : undefined;

    const deleteRequestedEvents = db
      .delete(schema.gameEvents)
      .where(
        and(
          eq(schema.gameEvents.userId, userId),
          scoreSafe,
          inArray(schema.gameEvents.clientId, uniqueIds),
        ),
      )
      .returning({ clientId: schema.gameEvents.clientId });

    const deletedRows =
      suspensionIds.length > 0
        ? (
            await db.batch([
              db
                .delete(schema.gameEvents)
                .where(
                  and(
                    eq(schema.gameEvents.userId, userId),
                    scoreSafe,
                    inArray(
                      schema.gameEvents.suspensionEndedSuspensionId,
                      suspensionIds,
                    ),
                  ),
                ),
              deleteRequestedEvents,
            ])
          )[1]
        : await deleteRequestedEvents;

    if (deletedRows.length < uniqueIds.length) {
      throw new HTTPException(409, {
        message: affectedGames.length
          ? "Goal or score changed. Check the scoreboard before undoing."
          : "That event was already removed",
      });
    }
    return c.body(null, 204);
  });

export const playerEventsRoutes = gameEventsRoutes;
