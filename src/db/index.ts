import "server-only";
import { drizzle } from "drizzle-orm/libsql";
import { createSelectSchema } from "drizzle-orm/zod";
import type {
  ActiveGame,
  ClientId,
  Game,
  GameEvent,
  GamePlayer,
  MatchClock,
  PlayerEvent,
  QuickSubPair,
  Team,
  TeamPlayer,
} from "@/datamodel";
import { clientIdSchema, gameEventSchema, matchClockSchema } from "@/datamodel";
import { parseClientId } from "@/lib/clientId";
import * as schema from "./schema";

export type DbGameEvent = typeof schema.gameEvents.$inferSelect;
export type DbGameEventInsert = typeof schema.gameEvents.$inferInsert;
export type DbGameLineup = typeof schema.gameLineups.$inferSelect;
export type DbGameLineupInsert = typeof schema.gameLineups.$inferInsert;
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

export const dbGameEventSchema = createSelectSchema(schema.gameEvents);

export interface GameEventResolvedIds {
  playerId?: ClientId | null;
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

const dbGameEventToDomainSchema = dbGameEventSchema
  .extend({
    gameClientId: clientIdSchema,
    resolvedPlayerId: clientIdSchema.nullable().default(null),
    resolvedPlayerInId: clientIdSchema.nullable().default(null),
    resolvedServedById: clientIdSchema.nullable().default(null),
  })
  .transform((row): unknown => {
    const base = {
      id: row.clientId,
      sequence: row.id,
      gameId: row.gameClientId,
      elapsedSeconds: row.elapsedSeconds,
      half: row.half,
    };

    if (row.eventType === "opponentGoal") {
      return {
        ...base,
        eventType: "opponentGoal",
        team: row.team,
        scoreDelta: row.scoreDelta,
      };
    }

    if (row.eventType === "scoreAdjustment") {
      return {
        ...base,
        eventType: "scoreAdjustment",
        team: row.team,
        scoreDelta: row.scoreDelta,
        note: row.note ?? null,
      };
    }

    if (row.resolvedPlayerId === null) {
      throw new Error("Missing playerId in DB row for player event");
    }

    const playerBase = {
      ...base,
      team: row.team,
      playerId: row.resolvedPlayerId,
    };

    if (row.eventType === "shot") {
      return {
        ...playerBase,
        eventType: "shot",
        event: {
          outcome: row.shotOutcome,
          situation: row.shotSituation,
          zone: row.shotZone,
          aim: row.shotAim,
        },
      };
    }

    if (row.eventType === "substitution") {
      if (row.resolvedPlayerInId === null) {
        throw new Error("Missing substitutionPlayerInId in DB row");
      }
      return {
        ...playerBase,
        eventType: "substitution",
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
        ...playerBase,
        eventType: "twoMinuteSuspension",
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
        ...playerBase,
        eventType: "twoMinuteSuspensionEnded",
        event: {
          suspensionId: parseClientId(row.suspensionEndedSuspensionId),
        },
      };
    }

    return {
      ...playerBase,
      eventType: row.eventType,
    };
  })
  .pipe(gameEventSchema);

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

export function dbRowToGameEvent(
  row: DbGameEvent,
  gameClientId: string,
  resolvedIds: GameEventResolvedIds = {},
): GameEvent {
  return dbGameEventToDomainSchema.parse({
    ...row,
    gameClientId,
    resolvedPlayerId: resolvedIds.playerId ?? null,
    resolvedPlayerInId: resolvedIds.playerInId ?? null,
    resolvedServedById: resolvedIds.servedById ?? null,
  });
}

export function playerEventToDbRow(
  event: PlayerEvent,
  userId: string,
  gameId: number,
  playerIds: PlayerEventDbPlayerIds,
): DbGameEventInsert {
  const base: DbGameEventInsert = {
    userId,
    clientId: event.id,
    gameId,
    half: event.half,
    elapsedSeconds: event.elapsedSeconds,
    eventType: event.eventType,
    team: event.team,
    playerId: playerIds.playerId,
    shotOutcome: null,
    shotSituation: null,
    shotZone: null,
    shotAim: null,
    substitutionPlayerInId: null,
    suspensionServedById: null,
    suspensionEndedSuspensionId: null,
    scoreDelta: null,
    note: null,
  };

  if (event.eventType === "shot") {
    return {
      ...base,
      shotOutcome: event.event.outcome,
      shotSituation: event.event.situation,
      shotZone: event.event.zone,
      shotAim: event.event.aim,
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
    isGoalkeeper: row.isGoalkeeper,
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
    isGoalkeeper: row.isGoalkeeper,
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
