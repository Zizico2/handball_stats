import "server-only";
import { drizzle } from "drizzle-orm/libsql";
import { createSelectSchema } from "drizzle-orm/zod";
import type {
  ActiveGame,
  ClientId,
  Game,
  GamePlayer,
  MatchClock,
  PlayerEvent,
  QuickSubPair,
  Team,
  TeamPlayer,
} from "@/datamodel";
import {
  clientIdSchema,
  matchClockSchema,
  playerEventSchema,
} from "@/datamodel";
import { parseClientId } from "@/lib/clientId";
import * as schema from "./schema";

export type DbPlayerEvent = typeof schema.playerEvents.$inferSelect;
export type DbPlayerEventInsert = typeof schema.playerEvents.$inferInsert;
export type DbTeam = typeof schema.teams.$inferSelect;
export type DbTeamInsert = typeof schema.teams.$inferInsert;
export type DbTeamPlayer = typeof schema.teamPlayers.$inferSelect;
export type DbQuickSubPair = typeof schema.quickSubPairs.$inferSelect;
export type DbQuickSubPairInsert = typeof schema.quickSubPairs.$inferInsert;
export type DbGame = typeof schema.games.$inferSelect;
export type DbGameInsert = typeof schema.games.$inferInsert;
export type DbGamePlayer = typeof schema.gamePlayers.$inferSelect;
export type DbGamePlayerInsert = typeof schema.gamePlayers.$inferInsert;
export type DbActiveGame = typeof schema.activeGame.$inferSelect;
export type DbActiveGameInsert = typeof schema.activeGame.$inferInsert;

export const dbPlayerEventSchema = createSelectSchema(schema.playerEvents);

export interface PlayerEventResolvedIds {
  playerId: ClientId;
  playerInId?: ClientId | null;
  servedById?: ClientId | null;
}

export interface PlayerEventDbPlayerIds {
  playerId: number;
  substitutionPlayerInId?: number | null;
  suspensionServedById?: number | null;
}

export interface QuickSubPairResolvedIds {
  playerAId: ClientId;
  playerBId: ClientId;
}

export interface QuickSubPairDbPlayerIds {
  playerAId: number;
  playerBId: number;
}

const dbPlayerEventToDomainSchema = dbPlayerEventSchema
  .extend({
    gameClientId: clientIdSchema,
    resolvedPlayerId: clientIdSchema,
    resolvedPlayerInId: clientIdSchema.nullable().default(null),
    resolvedServedById: clientIdSchema.nullable().default(null),
  })
  .transform((row): unknown => {
    const base = {
      id: row.clientId,
      sequence: row.id,
      playerId: row.resolvedPlayerId,
      game_id: row.gameClientId,
      ellapsed_seconds: row.ellapsedSeconds,
      half: row.half,
    };

    if (row.eventType === "shot") {
      return {
        ...base,
        eventType: row.eventType,
        eventGroup: row.eventGroup,
        event: {
          goal: row.shotGoal ?? false,
          // Older writes allowed blocked goals. Preserve the recorded score on read.
          direction:
            row.shotGoal && row.shotDirection === "Blocked"
              ? "OnTarget"
              : row.shotDirection,
          position: row.shotPosition,
          ...(row.shotAim !== null ? { aim: row.shotAim } : {}),
        },
      };
    }

    if (row.eventType === "substitution") {
      if (row.resolvedPlayerInId === null) {
        throw new Error("Missing substitutionPlayerInId in DB row");
      }
      return {
        ...base,
        eventType: row.eventType,
        eventGroup: row.eventGroup,
        event: {
          playerInId: row.resolvedPlayerInId,
        },
      };
    }

    if (row.eventType === "twoMinuteSuspension") {
      if (row.resolvedServedById === null) {
        throw new Error("Missing suspensionServedById in DB row");
      }
      return {
        ...base,
        eventType: row.eventType,
        eventGroup: row.eventGroup,
        event: {
          servedById: row.resolvedServedById,
        },
      };
    }

    if (row.eventType === "twoMinuteSuspensionEnded") {
      if (row.suspensionEndedSuspensionId === null) {
        throw new Error("Missing suspensionEndedSuspensionId in DB row");
      }
      return {
        ...base,
        eventType: row.eventType,
        eventGroup: row.eventGroup,
        event: {
          suspensionId: parseClientId(row.suspensionEndedSuspensionId),
        },
      };
    }

    return {
      ...base,
      eventType: row.eventType,
      eventGroup: row.eventGroup,
    };
  })
  .pipe(playerEventSchema);

export function createDb(client: import("@libsql/client").Client) {
  return drizzle({ client });
}

export type AppDb = ReturnType<typeof createDb>;

export function dbRowToTeam(row: DbTeam): Team {
  return {
    id: parseClientId(row.clientId),
    name: row.name,
  };
}

export function teamToDbRow(team: Team, userId: string): DbTeamInsert {
  return {
    userId,
    clientId: team.id,
    name: team.name,
  };
}

export function dbRowToPlayerEvent(
  row: DbPlayerEvent,
  gameClientId: string,
  resolvedIds: PlayerEventResolvedIds,
): PlayerEvent {
  return dbPlayerEventToDomainSchema.parse({
    ...row,
    gameClientId,
    resolvedPlayerId: resolvedIds.playerId,
    resolvedPlayerInId: resolvedIds.playerInId ?? null,
    resolvedServedById: resolvedIds.servedById ?? null,
  });
}

export function playerEventToDbRow(
  event: PlayerEvent,
  userId: string,
  gameId: number,
  playerIds: PlayerEventDbPlayerIds,
): DbPlayerEventInsert {
  const base = {
    userId,
    clientId: event.id,
    playerId: playerIds.playerId,
    gameId,
    ellapsedSeconds: event.ellapsed_seconds,
    eventType: event.eventType,
    eventGroup: event.eventGroup,
    half: event.half,
    shotGoal: null as boolean | null,
    shotDirection: null as string | null,
    shotAim: null as string | null,
    shotPosition: null as string | null,
    substitutionPlayerInId: null as number | null,
    suspensionServedById: null as number | null,
    suspensionEndedSuspensionId: null as string | null,
  };

  if (event.eventType === "shot") {
    return {
      ...base,
      shotGoal: event.event.goal,
      shotDirection: event.event.direction,
      shotAim: event.event.aim ?? null,
      shotPosition: event.event.position,
    };
  }

  if (event.eventType === "substitution") {
    return {
      ...base,
      substitutionPlayerInId: playerIds.substitutionPlayerInId ?? null,
    };
  }

  if (event.eventType === "twoMinuteSuspension") {
    return {
      ...base,
      suspensionServedById: playerIds.suspensionServedById ?? null,
    };
  }

  if (event.eventType === "twoMinuteSuspensionEnded") {
    return {
      ...base,
      suspensionEndedSuspensionId: event.event.suspensionId,
    };
  }

  return base;
}

export function dbRowToTeamPlayer(
  row: DbTeamPlayer,
  teamClientId: string,
): TeamPlayer {
  return {
    id: parseClientId(row.clientId),
    teamId: parseClientId(teamClientId),
    name: row.name,
    number: row.number,
  };
}

export function dbRowToQuickSubPair(
  row: DbQuickSubPair,
  teamClientId: string,
  resolvedIds: QuickSubPairResolvedIds,
): QuickSubPair {
  return {
    id: parseClientId(row.clientId),
    teamId: parseClientId(teamClientId),
    playerAId: resolvedIds.playerAId,
    playerBId: resolvedIds.playerBId,
  };
}

export function quickSubPairToDbRow(
  pair: QuickSubPair,
  userId: string,
  teamId: number,
  playerIds: QuickSubPairDbPlayerIds,
): DbQuickSubPairInsert {
  return {
    userId,
    clientId: pair.id,
    teamId,
    playerAId: playerIds.playerAId,
    playerBId: playerIds.playerBId,
  };
}

export function matchFields({
  opponentName,
  isHome,
  matchMode,
  halfDurationMinutes,
}: Game | DbGame) {
  return { opponentName, isHome, matchMode, halfDurationMinutes };
}
export function dbRowToMatchEvent(row: typeof schema.matchEvents.$inferSelect) {
  return {
    id: parseClientId(row.clientId),
    half: row.half,
    ellapsed_seconds: row.ellapsedSeconds,
    eventType: row.eventType,
    team: row.team,
    scoreDelta: row.scoreDelta,
    note: row.note ?? undefined,
  };
}
export function dbRowToGamePlayer(
  row: DbGamePlayer,
  gameClientId: string,
  playerClientId: string,
): GamePlayer {
  return {
    id: parseClientId(playerClientId),
    gameId: parseClientId(gameClientId),
    name: row.name,
    number: row.number,
  };
}

export function dbRowToGame(row: DbGame, homeTeamClientId: string): Game {
  return {
    id: parseClientId(row.clientId),
    homeTeamId: parseClientId(homeTeamClientId),
    ...matchFields(row),
    createdAt: row.createdAt,
  };
}

export function dbRowToMatchClock(row: DbGame): MatchClock {
  return matchClockSchema.parse({
    phase: row.clockPhase,
    accumulatedMs: row.clockAccumulatedMs,
    runningSinceMs: row.clockRunningSinceMs,
    firstHalfDurationMs: row.firstHalfDurationMs ?? null,
    version: row.clockVersion,
  });
}

export function gameToDbRow(
  game: Game,
  userId: string,
  homeTeamId: number,
): DbGameInsert {
  return {
    userId,
    clientId: game.id,
    homeTeamId,
    ...matchFields(game),
    createdAt: game.createdAt,
  };
}

export function dbRowToActiveGame(
  game: DbGame,
  homeTeamClientId: string,
): ActiveGame {
  return {
    id: 1,
    gameId: parseClientId(game.clientId),
    homeTeamId: parseClientId(homeTeamClientId),
    ...matchFields(game),
    clock: dbRowToMatchClock(game),
  };
}

export function activeGameToDbRow(
  userId: string,
  gameId: number,
  homeTeamId: number,
): DbActiveGameInsert {
  return {
    userId,
    gameId,
    homeTeamId,
  };
}
