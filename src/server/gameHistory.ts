import "server-only";
import { auth } from "@clerk/nextjs/server";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { ClientId, PlayerEvent } from "@/datamodel";
import { type AppDb, type DbPlayerEvent, dbRowToPlayerEvent } from "@/db";
import { PLAYER_EVENTS_CSV_COLUMN_KEYS } from "@/db/playerEventCsv";
import * as schema from "@/db/schema";
import { parseClientId } from "@/lib/clientId";
import { getDb } from "@/server/db";

export { PLAYER_EVENTS_CSV_COLUMN_KEYS };

const PAST_GAME_CSV_PLAYER_METADATA_COLUMNS = [
  "playerId",
  "playerName",
  "substitutionPlayerInId",
  "substitutionPlayerInName",
  "suspensionServedById",
  "suspensionServedByName",
] as const;

export const PAST_GAME_EVENTS_CSV_COLUMN_KEYS = [
  ...PLAYER_EVENTS_CSV_COLUMN_KEYS,
  ...PAST_GAME_CSV_PLAYER_METADATA_COLUMNS,
] as const;

function toCsvCell(value: unknown) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export interface PastGameSummary {
  id: ClientId;
  createdAt: string;
  homeTeamName: string;
  score: number;
  eventCount: number;
}

export interface PastGamePlayer {
  id: ClientId | null;
  name: string;
  number: number;
}

export interface PastGameLog {
  game: { id: ClientId; createdAt: string; homeTeamName: string };
  players: PastGamePlayer[];
  events: ReturnType<typeof dbRowToPlayerEvent>[];
  hasRosterSnapshot: boolean;
  unresolvedPlayerNumbers: number[];
}

interface LoadedGameRoster {
  players: PastGamePlayer[];
  nameByInternalId: Map<number, string>;
  clientIdByInternalId: Map<number, ClientId>;
  hasRosterSnapshot: boolean;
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
        gameId: schema.playerEvents.gameId,
        eventType: schema.playerEvents.eventType,
        shotGoal: schema.playerEvents.shotGoal,
      })
      .from(schema.playerEvents)
      .where(eq(schema.playerEvents.userId, userId)),
  ]);

  const activeGameIds = new Set(activeRows.map((row) => row.gameId));
  const statsByGameId = new Map<
    number,
    { score: number; eventCount: number }
  >();
  for (const row of eventRows) {
    const stats = statsByGameId.get(row.gameId) ?? { score: 0, eventCount: 0 };
    stats.eventCount += 1;
    if (row.eventType === "shot" && row.shotGoal) stats.score += 1;
    statsByGameId.set(row.gameId, stats);
  }

  return games
    .filter(({ game }) => !activeGameIds.has(game.id))
    .map(({ game, homeTeamName }) => {
      const stats = statsByGameId.get(game.id) ?? { score: 0, eventCount: 0 };
      return {
        id: parseClientId(game.clientId),
        createdAt: game.createdAt,
        homeTeamName,
        score: stats.score,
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
  game: Pick<typeof schema.games.$inferSelect, "id" | "homeTeamId">,
  eventRows: DbPlayerEvent[],
): Promise<LoadedGameRoster> {
  const snapshotRows = await db
    .select({
      teamPlayerId: schema.gamePlayers.teamPlayerId,
      teamPlayerClientId: schema.gamePlayers.teamPlayerClientId,
      name: schema.gamePlayers.name,
      number: schema.gamePlayers.number,
    })
    .from(schema.gamePlayers)
    .where(
      and(
        eq(schema.gamePlayers.userId, userId),
        eq(schema.gamePlayers.gameId, game.id),
      ),
    )
    .orderBy(asc(schema.gamePlayers.number), asc(schema.gamePlayers.id));

  const nameByInternalId = new Map<number, string>();
  const clientIdByInternalId = new Map<number, ClientId>();
  const seenClientIds = new Set<ClientId>();

  let players: PastGamePlayer[];
  let hasRosterSnapshot: boolean;

  if (snapshotRows.length > 0) {
    hasRosterSnapshot = true;
    players = snapshotRows.map((row) => {
      const id =
        row.teamPlayerClientId === null
          ? null
          : parseClientId(row.teamPlayerClientId);
      if (row.teamPlayerId !== null) {
        nameByInternalId.set(row.teamPlayerId, row.name);
        if (id !== null) {
          clientIdByInternalId.set(row.teamPlayerId, id);
        }
      }
      if (id !== null) {
        seenClientIds.add(id);
      }
      return {
        id,
        name: row.name,
        number: row.number,
      };
    });
  } else {
    hasRosterSnapshot = false;
    const fallbackRows = await db
      .select({
        id: schema.teamPlayers.id,
        clientId: schema.teamPlayers.clientId,
        name: schema.teamPlayers.name,
        number: schema.teamPlayers.number,
      })
      .from(schema.teamPlayers)
      .where(
        and(
          eq(schema.teamPlayers.userId, userId),
          eq(schema.teamPlayers.teamId, game.homeTeamId),
          isNull(schema.teamPlayers.archivedAt),
        ),
      )
      .orderBy(asc(schema.teamPlayers.number), asc(schema.teamPlayers.id));

    players = fallbackRows.map((row) => {
      const id = parseClientId(row.clientId);
      nameByInternalId.set(row.id, row.name);
      clientIdByInternalId.set(row.id, id);
      seenClientIds.add(id);
      return {
        id,
        name: row.name,
        number: row.number,
      };
    });
  }

  // Also resolve any stable player IDs referenced directly on events (including
  // archived team_players) so identity survives even without a snapshot row.
  const referencedInternalIds = [
    ...new Set(
      eventRows.flatMap((row) => [
        ...(row.playerId === null ? [] : [row.playerId]),
        ...(row.substitutionPlayerInId === null
          ? []
          : [row.substitutionPlayerInId]),
        ...(row.suspensionServedById === null
          ? []
          : [row.suspensionServedById]),
      ]),
    ),
  ].filter((id) => !clientIdByInternalId.has(id) || !nameByInternalId.has(id));

  if (referencedInternalIds.length > 0) {
    const referencedRows = await db
      .select({
        id: schema.teamPlayers.id,
        clientId: schema.teamPlayers.clientId,
        name: schema.teamPlayers.name,
        number: schema.teamPlayers.number,
      })
      .from(schema.teamPlayers)
      .where(
        and(
          eq(schema.teamPlayers.userId, userId),
          inArray(schema.teamPlayers.id, referencedInternalIds),
        ),
      );

    for (const row of referencedRows) {
      const clientId = parseClientId(row.clientId);
      if (!clientIdByInternalId.has(row.id)) {
        clientIdByInternalId.set(row.id, clientId);
      }
      if (!nameByInternalId.has(row.id)) {
        nameByInternalId.set(row.id, row.name);
      }
      if (!seenClientIds.has(clientId)) {
        seenClientIds.add(clientId);
        players.push({
          id: clientId,
          name: row.name,
          number: row.number,
        });
      }
    }
  }

  return {
    players,
    nameByInternalId,
    clientIdByInternalId,
    hasRosterSnapshot,
  };
}

function collectUnresolvedPlayerNumbers(
  events: PlayerEvent[],
  players: PastGamePlayer[],
): number[] {
  const knownIds = new Set(
    players.flatMap((player) => (player.id === null ? [] : [player.id])),
  );
  const knownNumbers = new Set(players.map((player) => player.number));
  const unresolved = new Set<number>();

  const checkParticipant = (
    number: number,
    playerId: ClientId | null | undefined,
  ) => {
    if (playerId != null) {
      if (!knownIds.has(playerId)) {
        unresolved.add(number);
      }
      return;
    }
    if (!knownNumbers.has(number)) {
      unresolved.add(number);
    }
  };

  for (const event of events) {
    checkParticipant(event.player, event.playerId);
    if (event.eventType === "substitution") {
      checkParticipant(event.event.playerIn, event.event.playerInId);
    }
    if (event.eventType === "twoMinuteSuspension") {
      checkParticipant(event.event.servedBy, event.event.servedById);
    }
  }

  return [...unresolved].toSorted((a, b) => a - b);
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
  const eventRows = await db
    .select()
    .from(schema.playerEvents)
    .where(
      and(
        eq(schema.playerEvents.userId, userId),
        eq(schema.playerEvents.gameId, game.id),
      ),
    )
    .orderBy(asc(schema.playerEvents.id));

  const roster = await loadGameRoster(db, userId, game, eventRows);

  const events = eventRows.map((row) =>
    dbRowToPlayerEvent(row, game.clientId, {
      playerId:
        row.playerId === null
          ? null
          : (roster.clientIdByInternalId.get(row.playerId) ?? null),
      playerInId:
        row.substitutionPlayerInId === null
          ? null
          : (roster.clientIdByInternalId.get(row.substitutionPlayerInId) ??
            null),
      servedById:
        row.suspensionServedById === null
          ? null
          : (roster.clientIdByInternalId.get(row.suspensionServedById) ?? null),
    }),
  );

  return {
    game: {
      id: parseClientId(game.clientId),
      createdAt: game.createdAt,
      homeTeamName,
    },
    players: roster.players,
    events,
    hasRosterSnapshot: roster.hasRosterSnapshot,
    unresolvedPlayerNumbers: collectUnresolvedPlayerNumbers(
      events,
      roster.players,
    ),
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
  const rows = await db
    .select()
    .from(schema.playerEvents)
    .where(
      and(
        eq(schema.playerEvents.userId, userId),
        eq(schema.playerEvents.gameId, loaded.game.id),
      ),
    )
    .orderBy(asc(schema.playerEvents.id));
  const roster = await loadGameRoster(db, userId, loaded.game, rows);
  const playerNameByNumber = new Map(
    roster.players.map((player) => [player.number, player.name]),
  );

  const resolveCsvIdentity = (
    number: number | null,
    internalId: number | null,
  ) => {
    if (number === null) {
      return { id: null, name: null };
    }
    if (internalId !== null) {
      return {
        id: roster.clientIdByInternalId.get(internalId) ?? null,
        name: roster.nameByInternalId.get(internalId) ?? null,
      };
    }
    return {
      id: null,
      name: playerNameByNumber.get(number) ?? null,
    };
  };

  const csvRows = [PAST_GAME_EVENTS_CSV_COLUMN_KEYS.join(",")];
  for (const row of rows) {
    const baseCells = PLAYER_EVENTS_CSV_COLUMN_KEYS.map((key) =>
      toCsvCell(row[key]),
    );
    const actor = resolveCsvIdentity(row.player, row.playerId);
    const subIn = resolveCsvIdentity(
      row.substitutionPlayerIn,
      row.substitutionPlayerInId,
    );
    const servedBy = resolveCsvIdentity(
      row.suspensionServedBy,
      row.suspensionServedById,
    );
    const metadataCells = [
      toCsvCell(actor.id),
      toCsvCell(actor.name),
      toCsvCell(subIn.id),
      toCsvCell(subIn.name),
      toCsvCell(servedBy.id),
      toCsvCell(servedBy.name),
    ];
    csvRows.push([...baseCells, ...metadataCells].join(","));
  }
  return {
    fileName: `game-${gameId}-player-events.csv`,
    csv: `${csvRows.join("\n")}\n`,
  };
}
