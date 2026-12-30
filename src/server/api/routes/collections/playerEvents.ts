import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ClientId, MatchClock, MatchHalf } from "@/datamodel";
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

interface RosterIdentityEntry {
  internalId: number;
  clientId: ClientId;
  number: number;
}

interface GameRosterLookup {
  byClientId: Map<ClientId, RosterIdentityEntry>;
  byNumber: Map<number, RosterIdentityEntry>;
}

async function loadGameRosterLookups(
  db: AppDb,
  userId: string,
  games: Array<{ id: number; homeTeamId: number }>,
): Promise<Map<number, GameRosterLookup>> {
  const lookups = new Map<number, GameRosterLookup>();
  if (games.length === 0) return lookups;

  const gameIds = [...new Set(games.map((game) => game.id))];
  const snapshotRows = await db
    .select({
      gameId: schema.gamePlayers.gameId,
      teamPlayerId: schema.gamePlayers.teamPlayerId,
      teamPlayerClientId: schema.gamePlayers.teamPlayerClientId,
      number: schema.gamePlayers.number,
    })
    .from(schema.gamePlayers)
    .where(
      and(
        eq(schema.gamePlayers.userId, userId),
        inArray(schema.gamePlayers.gameId, gameIds),
      ),
    )
    .orderBy(asc(schema.gamePlayers.id));

  for (const row of snapshotRows) {
    if (row.teamPlayerId === null || row.teamPlayerClientId === null) continue;
    let lookup = lookups.get(row.gameId);
    if (!lookup) {
      lookup = { byClientId: new Map(), byNumber: new Map() };
      lookups.set(row.gameId, lookup);
    }
    const entry: RosterIdentityEntry = {
      internalId: row.teamPlayerId,
      clientId: parseClientId(row.teamPlayerClientId),
      number: row.number,
    };
    lookup.byClientId.set(entry.clientId, entry);
    if (!lookup.byNumber.has(entry.number)) {
      lookup.byNumber.set(entry.number, entry);
    }
  }

  // Legacy games started before game_players fall back to active team_players.
  const legacyGames = games.filter((game) => !lookups.has(game.id));
  if (legacyGames.length > 0) {
    const teamIds = [...new Set(legacyGames.map((game) => game.homeTeamId))];
    const teamPlayerRows = await db
      .select({
        id: schema.teamPlayers.id,
        clientId: schema.teamPlayers.clientId,
        teamId: schema.teamPlayers.teamId,
        number: schema.teamPlayers.number,
      })
      .from(schema.teamPlayers)
      .where(
        and(
          eq(schema.teamPlayers.userId, userId),
          inArray(schema.teamPlayers.teamId, teamIds),
          isNull(schema.teamPlayers.archivedAt),
        ),
      )
      .orderBy(asc(schema.teamPlayers.id));

    for (const game of legacyGames) {
      const lookup: GameRosterLookup = {
        byClientId: new Map(),
        byNumber: new Map(),
      };
      for (const row of teamPlayerRows) {
        if (row.teamId !== game.homeTeamId) continue;
        const entry: RosterIdentityEntry = {
          internalId: row.id,
          clientId: parseClientId(row.clientId),
          number: row.number,
        };
        lookup.byClientId.set(entry.clientId, entry);
        if (!lookup.byNumber.has(entry.number)) {
          lookup.byNumber.set(entry.number, entry);
        }
      }
      lookups.set(game.id, lookup);
    }
  }

  return lookups;
}

function resolveParticipantIdentity(
  lookup: GameRosterLookup | undefined,
  number: number,
  providedClientId: ClientId | null | undefined,
): { internalId: number | null; clientId: ClientId | null } {
  if (providedClientId != null) {
    const matched = lookup?.byClientId.get(providedClientId);
    if (!matched || matched.number !== number) {
      throw new HTTPException(400, {
        message: "Player event references a player not on the match roster",
      });
    }
    return { internalId: matched.internalId, clientId: matched.clientId };
  }

  const byNumber = lookup?.byNumber.get(number);
  if (byNumber) {
    return { internalId: byNumber.internalId, clientId: byNumber.clientId };
  }
  return { internalId: null, clientId: null };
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
      rows.map(({ event, gameClientId }) =>
        dbRowToPlayerEvent(event, gameClientId, {
          playerId:
            event.playerId === null
              ? null
              : (clientIdsByInternalId.get(event.playerId) ?? null),
          playerInId:
            event.substitutionPlayerInId === null
              ? null
              : (clientIdsByInternalId.get(event.substitutionPlayerInId) ??
                null),
          servedById:
            event.suspensionServedById === null
              ? null
              : (clientIdsByInternalId.get(event.suspensionServedById) ?? null),
        }),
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

    const rosterLookups = await loadGameRosterLookups(db, userId, [
      ...gamesByClientId.values(),
    ]);

    const nowMs = Date.now();
    const resolvedIdsByEventClientId = new Map<
      ClientId,
      PlayerEventResolvedIds
    >();
    const rows = items.map((item) => {
      const game = gamesByClientId.get(item.game_id);
      if (!game) {
        throw new HTTPException(400, {
          message: "Player events must reference an existing game",
        });
      }
      const lookup = rosterLookups.get(game.id);
      const actor = resolveParticipantIdentity(
        lookup,
        item.player,
        item.playerId,
      );
      const subIn =
        item.eventType === "substitution"
          ? resolveParticipantIdentity(
              lookup,
              item.event.playerIn,
              item.event.playerInId,
            )
          : { internalId: null, clientId: null };
      const servedBy =
        item.eventType === "twoMinuteSuspension"
          ? resolveParticipantIdentity(
              lookup,
              item.event.servedBy,
              item.event.servedById,
            )
          : { internalId: null, clientId: null };

      resolvedIdsByEventClientId.set(item.id, {
        playerId: actor.clientId,
        playerInId: subIn.clientId,
        servedById: servedBy.clientId,
      });

      const dbPlayerIds = {
        playerId: actor.internalId,
        substitutionPlayerInId: subIn.internalId,
        suspensionServedById: servedBy.internalId,
      };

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
          dbPlayerIds,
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
        dbPlayerIds,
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
        if (!item) throw new Error("Inserted event was not in the request");
        return dbRowToPlayerEvent(
          row,
          item.game_id,
          resolvedIdsByEventClientId.get(eventClientId),
        );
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
