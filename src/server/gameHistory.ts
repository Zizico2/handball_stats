import "server-only";
import { auth } from "@clerk/nextjs/server";
import { and, asc, desc, eq } from "drizzle-orm";
import type { ClientId, GameEvent, GameLineup, MatchHalf } from "@/datamodel";
import { type AppDb, dbRowToGameEvent } from "@/db";
import { GAME_EVENTS_CSV_COLUMN_KEYS } from "@/db/playerEventCsv";
import * as schema from "@/db/schema";
import { parseClientId } from "@/lib/clientId";
import { getDb } from "@/server/db";

export {
  GAME_EVENTS_CSV_COLUMN_KEYS,
  GAME_EVENTS_CSV_COLUMN_KEYS as PLAYER_EVENTS_CSV_COLUMN_KEYS,
};

function toCsvCell(value: unknown) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export interface PastGameSummary {
  id: ClientId;
  createdAt: string;
  homeTeamName: string;
  opponentName: string;
  isHome: boolean;
  opponentScore: number;
  score: number;
  eventCount: number;
}

export interface PastGamePlayer {
  id: ClientId;
  name: string;
  number: number;
  isGoalkeeper: boolean;
}

export interface PastGameLog {
  game: {
    id: ClientId;
    createdAt: string;
    homeTeamName: string;
    isHome: boolean;
    opponentName: string;
  };
  players: PastGamePlayer[];
  lineups: GameLineup[];
  events: GameEvent[];
}

interface RosterEntry extends PastGamePlayer {
  internalId: number;
}

export async function listPastGames(): Promise<PastGameSummary[]> {
  const { userId } = await auth();
  if (!userId) return [];

  const db = await getDb();
  const [games, activeRows, eventRows] = await Promise.all([
    db
      .select({ game: schema.games, homeTeamName: schema.teams.name })
      .from(schema.games)
      .innerJoin(
        schema.teams,
        and(
          eq(schema.teams.userId, schema.games.userId),
          eq(schema.teams.id, schema.games.homeTeamId),
        ),
      )
      .where(eq(schema.games.userId, userId))
      .orderBy(desc(schema.games.createdAt)),
    db
      .select({ gameId: schema.activeGame.gameId })
      .from(schema.activeGame)
      .where(eq(schema.activeGame.userId, userId)),
    db
      .select({
        gameId: schema.gameEvents.gameId,
        eventType: schema.gameEvents.eventType,
        team: schema.gameEvents.team,
        shotOutcome: schema.gameEvents.shotOutcome,
        scoreDelta: schema.gameEvents.scoreDelta,
      })
      .from(schema.gameEvents)
      .where(eq(schema.gameEvents.userId, userId)),
  ]);

  const activeGameIds = new Set(activeRows.map((row) => row.gameId));
  const statsByGameId = new Map<
    number,
    { opponentScore: number; score: number; eventCount: number }
  >();
  for (const row of eventRows) {
    const stats = statsByGameId.get(row.gameId) ?? {
      score: 0,
      opponentScore: 0,
      eventCount: 0,
    };
    stats.eventCount += 1;
    if (row.eventType === "shot" && row.shotOutcome === "goal") {
      stats.score += 1;
    } else if (
      (row.eventType === "opponentGoal" ||
        row.eventType === "scoreAdjustment") &&
      row.scoreDelta !== null
    ) {
      stats[row.team === "us" ? "score" : "opponentScore"] += row.scoreDelta;
    }
    statsByGameId.set(row.gameId, stats);
  }

  return games
    .filter(({ game }) => !activeGameIds.has(game.id))
    .map(({ game, homeTeamName }) => {
      const stats = statsByGameId.get(game.id) ?? {
        score: 0,
        opponentScore: 0,
        eventCount: 0,
      };
      return {
        id: parseClientId(game.clientId),
        createdAt: game.createdAt,
        homeTeamName,
        isHome: game.isHome,
        opponentName: game.opponentName,
        score: Math.max(0, stats.score),
        opponentScore: Math.max(0, stats.opponentScore),
        eventCount: stats.eventCount,
      };
    });
}

async function loadGame(userId: string, gameId: ClientId) {
  const db = await getDb();
  return db
    .select({ game: schema.games, homeTeamName: schema.teams.name })
    .from(schema.games)
    .innerJoin(
      schema.teams,
      and(
        eq(schema.teams.userId, schema.games.userId),
        eq(schema.teams.id, schema.games.homeTeamId),
      ),
    )
    .where(
      and(eq(schema.games.userId, userId), eq(schema.games.clientId, gameId)),
    )
    .get();
}

async function loadGameRoster(
  db: AppDb,
  userId: string,
  gameId: number,
): Promise<RosterEntry[]> {
  const rows = await db
    .select({
      internalId: schema.gamePlayers.teamPlayerId,
      clientId: schema.teamPlayers.clientId,
      name: schema.gamePlayers.name,
      number: schema.gamePlayers.number,
      isGoalkeeper: schema.gamePlayers.isGoalkeeper,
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
        eq(schema.gamePlayers.gameId, gameId),
      ),
    )
    .orderBy(asc(schema.gamePlayers.number), asc(schema.gamePlayers.id));

  return rows.map((row) => ({
    internalId: row.internalId,
    id: parseClientId(row.clientId),
    name: row.name,
    number: row.number,
    isGoalkeeper: row.isGoalkeeper,
  }));
}

export async function getPastGameLog(
  gameId: ClientId,
): Promise<PastGameLog | null> {
  const { userId } = await auth();
  if (!userId) return null;

  const loaded = await loadGame(userId, gameId);
  if (!loaded) return null;
  const { game, homeTeamName } = loaded;
  const db = await getDb();
  const [roster, eventRows, lineupRows] = await Promise.all([
    loadGameRoster(db, userId, game.id),
    db
      .select()
      .from(schema.gameEvents)
      .where(
        and(
          eq(schema.gameEvents.userId, userId),
          eq(schema.gameEvents.gameId, game.id),
        ),
      )
      .orderBy(asc(schema.gameEvents.id)),
    db
      .select()
      .from(schema.gameLineups)
      .where(
        and(
          eq(schema.gameLineups.userId, userId),
          eq(schema.gameLineups.gameId, game.id),
        ),
      )
      .orderBy(asc(schema.gameLineups.id)),
  ]);

  const byInternalId = new Map(
    roster.map((entry) => [entry.internalId, entry]),
  );

  const events = eventRows.map((row) => {
    if (
      row.eventType === "opponentGoal" ||
      row.eventType === "scoreAdjustment"
    ) {
      return dbRowToGameEvent(row, game.clientId);
    }
    const actor =
      row.playerId === null ? undefined : byInternalId.get(row.playerId);
    if (!actor) {
      throw new Error(
        "Game event references a player missing from game roster",
      );
    }
    return dbRowToGameEvent(row, game.clientId, {
      playerId: actor.id,
      playerInId:
        row.substitutionPlayerInId === null
          ? null
          : (byInternalId.get(row.substitutionPlayerInId)?.id ?? null),
      servedById:
        row.suspensionServedById === null
          ? null
          : (byInternalId.get(row.suspensionServedById)?.id ?? null),
    });
  });

  const lineupsByHalf = new Map<MatchHalf, ClientId[]>();
  for (const row of lineupRows) {
    const player = byInternalId.get(row.playerId);
    if (!player) continue;
    const list = lineupsByHalf.get(row.half) ?? [];
    list.push(player.id);
    lineupsByHalf.set(row.half, list);
  }
  const gameClientId = parseClientId(game.clientId);
  const lineups: GameLineup[] = [];
  for (const half of ["firstHalf", "secondHalf"] as const) {
    const playerIds = lineupsByHalf.get(half);
    if (playerIds && playerIds.length > 0) {
      lineups.push({ gameId: gameClientId, half, playerIds });
    }
  }

  return {
    game: {
      id: gameClientId,
      createdAt: game.createdAt,
      homeTeamName,
      isHome: game.isHome,
      opponentName: game.opponentName,
    },
    players: roster.map(({ id, name, number, isGoalkeeper }) => ({
      id,
      name,
      number,
      isGoalkeeper,
    })),
    lineups,
    events,
  };
}

export async function getPastGamePlayerEventsTableRows(
  gameId: ClientId,
): Promise<(typeof schema.gameEvents.$inferSelect)[] | null> {
  const { userId } = await auth();
  if (!userId) return null;
  const loaded = await loadGame(userId, gameId);
  if (!loaded) return null;
  const db = await getDb();
  return db
    .select()
    .from(schema.gameEvents)
    .where(
      and(
        eq(schema.gameEvents.userId, userId),
        eq(schema.gameEvents.gameId, loaded.game.id),
      ),
    )
    .orderBy(asc(schema.gameEvents.id));
}

export async function getPastGamePlayerEventsCsv(
  gameId: ClientId,
): Promise<{ fileName: string; csv: string } | null> {
  const { userId } = await auth();
  if (!userId) return null;
  const loaded = await loadGame(userId, gameId);
  if (!loaded) return null;
  const db = await getDb();
  const [roster, rows] = await Promise.all([
    loadGameRoster(db, userId, loaded.game.id),
    db
      .select()
      .from(schema.gameEvents)
      .where(
        and(
          eq(schema.gameEvents.userId, userId),
          eq(schema.gameEvents.gameId, loaded.game.id),
        ),
      )
      .orderBy(asc(schema.gameEvents.id)),
  ]);
  const byInternalId = new Map(
    roster.map((entry) => [entry.internalId, entry]),
  );

  const csvRows = [GAME_EVENTS_CSV_COLUMN_KEYS.join(",")];
  for (const row of rows) {
    const actor =
      row.playerId === null ? undefined : byInternalId.get(row.playerId);
    const subIn =
      row.substitutionPlayerInId === null
        ? undefined
        : byInternalId.get(row.substitutionPlayerInId);
    const servedBy =
      row.suspensionServedById === null
        ? undefined
        : byInternalId.get(row.suspensionServedById);

    const record: Record<
      (typeof GAME_EVENTS_CSV_COLUMN_KEYS)[number],
      unknown
    > = {
      team: row.team,
      playerId: actor?.id ?? null,
      playerNumber: actor?.number ?? null,
      playerName: actor?.name ?? null,
      elapsedSeconds: row.elapsedSeconds,
      eventType: row.eventType,
      half: row.half,
      shotOutcome: row.shotOutcome,
      shotSituation: row.shotSituation,
      shotZone: row.shotZone,
      shotAim: row.shotAim,
      substitutionPlayerInId: subIn?.id ?? null,
      substitutionPlayerInNumber: subIn?.number ?? null,
      substitutionPlayerInName: subIn?.name ?? null,
      suspensionServedById: servedBy?.id ?? null,
      suspensionServedByNumber: servedBy?.number ?? null,
      suspensionServedByName: servedBy?.name ?? null,
      suspensionEndedSuspensionId: row.suspensionEndedSuspensionId,
      scoreDelta: row.scoreDelta,
      note: row.note,
    };

    csvRows.push(
      GAME_EVENTS_CSV_COLUMN_KEYS.map((key) => toCsvCell(record[key])).join(
        ",",
      ),
    );
  }
  return {
    fileName: `game-${gameId}-events.csv`,
    csv: `${csvRows.join("\n")}\n`,
  };
}
