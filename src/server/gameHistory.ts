import "server-only";
import { auth } from "@clerk/nextjs/server";
import { and, asc, desc, eq } from "drizzle-orm";
import type { ClientId } from "@/datamodel";
import { type AppDb, dbRowToMatchEvent, dbRowToPlayerEvent } from "@/db";
import { PLAYER_EVENTS_CSV_COLUMN_KEYS } from "@/db/playerEventCsv";
import * as schema from "@/db/schema";
import { parseClientId } from "@/lib/clientId";
import { getDb } from "@/server/db";

export { PLAYER_EVENTS_CSV_COLUMN_KEYS };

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
}

export interface PastGameLog {
  game: {
    id: ClientId;
    createdAt: string;
    homeTeamName: string;
    isHome: boolean;
    opponentName: string;
  };
  matchEvents: ReturnType<typeof dbRowToMatchEvent>[];
  players: PastGamePlayer[];
  events: ReturnType<typeof dbRowToPlayerEvent>[];
}

interface RosterEntry extends PastGamePlayer {
  internalId: number;
}

export async function listPastGames(): Promise<PastGameSummary[]> {
  const { userId } = await auth();
  if (!userId) return [];

  const db = await getDb();
  const [games, activeRows, eventRows, scoreRows] = await Promise.all([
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
        gameId: schema.playerEvents.gameId,
        eventType: schema.playerEvents.eventType,
        shotGoal: schema.playerEvents.shotGoal,
      })
      .from(schema.playerEvents)
      .where(eq(schema.playerEvents.userId, userId)),
    db
      .select({
        gameId: schema.matchEvents.gameId,
        team: schema.matchEvents.team,
        scoreDelta: schema.matchEvents.scoreDelta,
      })
      .from(schema.matchEvents)
      .where(eq(schema.matchEvents.userId, userId)),
  ]);

  const activeGameIds = new Set(activeRows.map((row) => row.gameId));
  const statsByGameId = new Map<
    number,
    { opponentScore: number; score: number; eventCount: number }
  >();
  for (const row of scoreRows) {
    const stats = statsByGameId.get(row.gameId) ?? {
      score: 0,
      opponentScore: 0,
      eventCount: 0,
    };
    stats.eventCount++;
    stats[row.team === "us" ? "score" : "opponentScore"] += row.scoreDelta;
    statsByGameId.set(row.gameId, stats);
  }
  for (const row of eventRows) {
    const stats = statsByGameId.get(row.gameId) ?? {
      score: 0,
      opponentScore: 0,
      eventCount: 0,
    };
    stats.eventCount += 1;
    if (row.eventType === "shot" && row.shotGoal) stats.score += 1;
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
        opponentScore: stats.opponentScore,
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
  const [roster, eventRows, scoreRows] = await Promise.all([
    loadGameRoster(db, userId, game.id),
    db
      .select()
      .from(schema.playerEvents)
      .where(
        and(
          eq(schema.playerEvents.userId, userId),
          eq(schema.playerEvents.gameId, game.id),
        ),
      )
      .orderBy(asc(schema.playerEvents.id)),
    db
      .select()
      .from(schema.matchEvents)
      .where(
        and(
          eq(schema.matchEvents.userId, userId),
          eq(schema.matchEvents.gameId, game.id),
        ),
      )
      .orderBy(schema.matchEvents.id),
  ]);

  const byInternalId = new Map(
    roster.map((entry) => [entry.internalId, entry]),
  );

  const events = eventRows.map((row) => {
    const actor = byInternalId.get(row.playerId);
    if (!actor) {
      throw new Error(
        "Player event references a player missing from game roster",
      );
    }
    return dbRowToPlayerEvent(row, game.clientId, {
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

  return {
    game: {
      id: parseClientId(game.clientId),
      createdAt: game.createdAt,
      homeTeamName,
      isHome: game.isHome,
      opponentName: game.opponentName,
    },
    matchEvents: scoreRows.map(dbRowToMatchEvent),
    players: roster.map(({ id, name, number }) => ({ id, name, number })),
    events,
  };
}

export async function getPastGamePlayerEventsTableRows(
  gameId: ClientId,
): Promise<(typeof schema.playerEvents.$inferSelect)[] | null> {
  const { userId } = await auth();
  if (!userId) return null;
  const loaded = await loadGame(userId, gameId);
  if (!loaded) return null;
  const db = await getDb();
  return db
    .select()
    .from(schema.playerEvents)
    .where(
      and(
        eq(schema.playerEvents.userId, userId),
        eq(schema.playerEvents.gameId, loaded.game.id),
      ),
    )
    .orderBy(asc(schema.playerEvents.id));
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
      .from(schema.playerEvents)
      .where(
        and(
          eq(schema.playerEvents.userId, userId),
          eq(schema.playerEvents.gameId, loaded.game.id),
        ),
      )
      .orderBy(asc(schema.playerEvents.id)),
  ]);
  const byInternalId = new Map(
    roster.map((entry) => [entry.internalId, entry]),
  );

  const csvRows = [PLAYER_EVENTS_CSV_COLUMN_KEYS.join(",")];
  for (const row of rows) {
    const actor = byInternalId.get(row.playerId);
    const subIn =
      row.substitutionPlayerInId === null
        ? undefined
        : byInternalId.get(row.substitutionPlayerInId);
    const servedBy =
      row.suspensionServedById === null
        ? undefined
        : byInternalId.get(row.suspensionServedById);

    const record: Record<
      (typeof PLAYER_EVENTS_CSV_COLUMN_KEYS)[number],
      unknown
    > = {
      playerId: actor?.id ?? null,
      playerNumber: actor?.number ?? null,
      playerName: actor?.name ?? null,
      ellapsedSeconds: row.ellapsedSeconds,
      eventType: row.eventType,
      eventGroup: row.eventGroup,
      half: row.half,
      shotGoal: row.shotGoal,
      shotDirection: row.shotDirection,
      shotAim: row.shotAim,
      shotPosition: row.shotPosition,
      substitutionPlayerInId: subIn?.id ?? null,
      substitutionPlayerInNumber: subIn?.number ?? null,
      substitutionPlayerInName: subIn?.name ?? null,
      suspensionServedById: servedBy?.id ?? null,
      suspensionServedByNumber: servedBy?.number ?? null,
      suspensionServedByName: servedBy?.name ?? null,
      suspensionEndedSuspensionId: row.suspensionEndedSuspensionId,
    };

    csvRows.push(
      PLAYER_EVENTS_CSV_COLUMN_KEYS.map((key) => toCsvCell(record[key])).join(
        ",",
      ),
    );
  }
  return {
    fileName: `game-${gameId}-player-events.csv`,
    csv: `${csvRows.join("\n")}\n`,
  };
}
