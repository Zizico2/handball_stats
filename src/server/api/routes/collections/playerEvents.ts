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
  type MatchClock,
  type MatchHalf,
  patchPlayerEventBodySchema,
} from "@/datamodel";
import {
  type AppDb,
  type DbPlayerEvent,
  dbRowToMatchClock,
  dbRowToPlayerEvent,
  type PlayerEventResolvedIds,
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

function resolveStartingPlayerHalf(clock: MatchClock): MatchHalf {
  if (clock.phase === "notStarted") return "firstHalf";
  if (clock.phase === "halftime") return "secondHalf";
  throw new HTTPException(409, {
    message: "The starting lineup can only be set before a half starts",
  });
}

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

    const referencedInternalIds = rows.flatMap(({ event }) => [
      event.playerId,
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
        const playerId = clientIdsByInternalId.get(event.playerId);
        if (!playerId) {
          throw new Error("Player event references a missing team player");
        }
        return dbRowToPlayerEvent(event, gameClientId, {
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
    const rosterByGameId = await loadGameRosterInternalIds(db, userId, gameIds);

    const disqualifiedByGameId = new Map<number, Set<ClientId>>();
    const suspensionCountsByGameId = new Map<number, Map<ClientId, number>>();
    if (gameIds.length > 0) {
      const existingSanctions = await db
        .select({
          gameId: schema.playerEvents.gameId,
          eventType: schema.playerEvents.eventType,
          playerClientId: schema.teamPlayers.clientId,
        })
        .from(schema.playerEvents)
        .innerJoin(
          schema.teamPlayers,
          and(
            eq(schema.teamPlayers.userId, schema.playerEvents.userId),
            eq(schema.teamPlayers.id, schema.playerEvents.playerId),
          ),
        )
        .where(
          and(
            eq(schema.playerEvents.userId, userId),
            inArray(schema.playerEvents.gameId, gameIds),
            inArray(schema.playerEvents.eventType, [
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

    // Resolve and validate all player IDs and disqualification state upfront.
    const resolvedPlayerIdsByEvent = new Map<
      ClientId,
      {
        internal: {
          playerId: number;
          substitutionPlayerInId: number | null;
          suspensionServedById: number | null;
        };
        external: PlayerEventResolvedIds;
      }
    >();

    for (const item of items) {
      const game = gamesByClientId.get(item.game_id);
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
          clientId: schema.playerEvents.clientId,
          playerId: schema.playerEvents.playerId,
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
        const game = gamesByClientId.get(item.game_id);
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
      const resolved = resolvedPlayerIdsByEvent.get(item.id);
      if (!game || !resolved) {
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
          resolved.internal,
        );
      }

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
        resolved.internal,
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
        const eventClientId = parseClientId(row.clientId);
        const item = itemsByClientId.get(eventClientId);
        const resolved = resolvedPlayerIdsByEvent.get(eventClientId);
        if (!item || !resolved) {
          throw new Error("Inserted event was not in the request");
        }
        return dbRowToPlayerEvent(row, item.game_id, resolved.external);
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
        .where(
          and(
            eq(schema.playerEvents.userId, userId),
            eq(schema.playerEvents.clientId, eventClientId),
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
          .select({ id: schema.playerEvents.id })
          .from(schema.playerEvents)
          .where(
            and(
              eq(schema.playerEvents.userId, userId),
              eq(
                schema.playerEvents.suspensionEndedSuspensionId,
                eventClientId,
              ),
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
          eventType: schema.playerEvents.eventType,
          playerClientId: schema.teamPlayers.clientId,
        })
        .from(schema.playerEvents)
        .innerJoin(
          schema.teamPlayers,
          and(
            eq(schema.teamPlayers.userId, schema.playerEvents.userId),
            eq(schema.teamPlayers.id, schema.playerEvents.playerId),
          ),
        )
        .where(
          and(
            eq(schema.playerEvents.userId, userId),
            eq(schema.playerEvents.gameId, gameId),
            ne(schema.playerEvents.id, existing.event.id),
            inArray(schema.playerEvents.eventType, [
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
        Boolean(existing.event.shotGoal) &&
        body.eventType === "shot" &&
        !body.event.goal;

      const { playerEvents, matchEvents } = schema;
      const remainingGoals = db
        .select({ count: sql<number>`count(*)` })
        .from(playerEvents)
        .where(
          and(
            eq(playerEvents.userId, userId),
            eq(playerEvents.gameId, matchEvents.gameId),
            eq(playerEvents.eventType, "shot"),
            eq(playerEvents.shotGoal, true),
            ne(playerEvents.clientId, eventClientId),
          ),
        );
      const scoreSafe = removingGoal
        ? notExists(
            db
              .select({ gameId: matchEvents.gameId })
              .from(matchEvents)
              .where(
                and(
                  eq(matchEvents.userId, userId),
                  eq(matchEvents.team, "us"),
                  eq(matchEvents.gameId, gameId),
                ),
              )
              .groupBy(matchEvents.gameId)
              .having(
                sql`sum(${matchEvents.scoreDelta}) + (${remainingGoals}) < 0`,
              ),
          )
        : undefined;

      const updateValues: Partial<typeof schema.playerEvents.$inferInsert> = {
        playerId: actor.internalId,
      };
      if (body.eventType === "shot") {
        updateValues.shotGoal = body.event.goal;
        updateValues.shotDirection = body.event.direction;
        updateValues.shotPosition = body.event.position;
        updateValues.shotAim = body.event.aim ?? null;
      } else if (body.eventType === "substitution" && subIn) {
        updateValues.substitutionPlayerInId = subIn.internalId;
      } else if (body.eventType === "twoMinuteSuspension" && servedBy) {
        updateValues.suspensionServedById = servedBy.internalId;
      }

      const [updated] = await db
        .update(schema.playerEvents)
        .set(updateValues)
        .where(
          and(
            eq(schema.playerEvents.userId, userId),
            eq(schema.playerEvents.clientId, eventClientId),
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
        dbRowToPlayerEvent(updated, existing.gameClientId, {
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
        clientId: schema.playerEvents.clientId,
        gameId: schema.playerEvents.gameId,
        shotGoal: schema.playerEvents.shotGoal,
        eventType: schema.playerEvents.eventType,
      })
      .from(schema.playerEvents)
      .where(
        and(
          eq(schema.playerEvents.userId, userId),
          inArray(schema.playerEvents.clientId, uniqueIds),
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
    // A second recorder may have reconciled away the goal since Undo opened.
    // Check the remaining score in the delete statement so both writes serialize.
    const affectedGames = existingRows
      .filter((row) => row.shotGoal)
      .map((row) => row.gameId);
    const { playerEvents, matchEvents } = schema;
    const remainingGoals = db
      .select({ count: sql<number>`count(*)` })
      .from(playerEvents)
      .where(
        and(
          eq(playerEvents.userId, userId),
          eq(playerEvents.gameId, matchEvents.gameId),
          eq(playerEvents.eventType, "shot"),
          eq(playerEvents.shotGoal, true),
          notInArray(playerEvents.clientId, uniqueIds),
        ),
      );
    const scoreSafe = affectedGames.length
      ? notExists(
          db
            .select({ gameId: matchEvents.gameId })
            .from(matchEvents)
            .where(
              and(
                eq(matchEvents.userId, userId),
                eq(matchEvents.team, "us"),
                inArray(matchEvents.gameId, affectedGames),
              ),
            )
            .groupBy(matchEvents.gameId)
            .having(
              sql`sum(${matchEvents.scoreDelta}) + (${remainingGoals}) < 0`,
            ),
        )
      : undefined;
    const deleteRequestedEvents = db
      .delete(schema.playerEvents)
      .where(
        and(
          eq(schema.playerEvents.userId, userId),
          scoreSafe,
          inArray(schema.playerEvents.clientId, uniqueIds),
        ),
      )
      .returning({ clientId: schema.playerEvents.clientId });
    const deletedRows =
      suspensionIds.length > 0
        ? (
            await db.batch([
              db
                .delete(schema.playerEvents)
                .where(
                  and(
                    eq(schema.playerEvents.userId, userId),
                    scoreSafe,
                    inArray(
                      schema.playerEvents.suspensionEndedSuspensionId,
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
