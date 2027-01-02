import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { ActiveGame, ClientId, Game, StartGameBody } from "@/datamodel";
import {
  type AppDb,
  type DbActiveGame,
  type DbGame,
  type DbGameInsert,
  dbRowToActiveGame,
  dbRowToGame,
  gameToDbRow,
} from "@/db";
import * as schema from "@/db/schema";
import { MIN_ROSTER_SIZE } from "@/lib/roster/minRosterSize";
import { isUniqueConstraintError } from "@/server/sqliteErrors";

export class StartGameConflictError extends Error {
  constructor(message = "An active game already exists") {
    super(message);
    this.name = "StartGameConflictError";
  }
}

export class StartGameTeamNotFoundError extends Error {
  constructor(teamId: ClientId) {
    super(`Team ${teamId} not found`);
    this.name = "StartGameTeamNotFoundError";
  }
}

export class StartGameRosterTooSmallError extends Error {
  readonly playerCount: number;

  constructor(playerCount: number) {
    super(
      `Team needs at least ${MIN_ROSTER_SIZE} player${MIN_ROSTER_SIZE === 1 ? "" : "s"} to start a game (found ${playerCount})`,
    );
    this.name = "StartGameRosterTooSmallError";
    this.playerCount = playerCount;
  }
}

export type StartGameInput = StartGameBody;

function gameIdSubquery(userId: string, gameClientId: ClientId) {
  return sql<number>`(SELECT ${schema.games.id} FROM ${schema.games} WHERE ${schema.games.userId} = ${userId} AND ${schema.games.clientId} = ${gameClientId})`;
}

/** Inserts the game, match-day roster snapshot, and active marker atomically. */
export async function insertGameAndActiveMarkerAtomic(
  db: AppDb,
  gameRow: DbGameInsert,
  userId: string,
  gameClientId: ClientId,
  homeTeamId: number,
  squadIds?: ClientId[],
): Promise<{ game: DbGame; activeGame: DbActiveGame }> {
  const [gamesRows, , activeRows] = await db.batch([
    db.insert(schema.games).values(gameRow).returning(),
    db.insert(schema.gamePlayers).select((qb) =>
      qb
        .select({
          userId: schema.teamPlayers.userId,
          gameId: gameIdSubquery(userId, gameClientId).as("game_id"),
          teamPlayerId: schema.teamPlayers.id,
          name: schema.teamPlayers.name,
          number: schema.teamPlayers.number,
          isGoalkeeper: schema.teamPlayers.isGoalkeeper,
        })
        .from(schema.teamPlayers)
        .where(
          and(
            eq(schema.teamPlayers.userId, userId),
            eq(schema.teamPlayers.teamId, gameRow.homeTeamId),
            squadIds
              ? inArray(schema.teamPlayers.clientId, squadIds)
              : undefined,
            isNull(schema.teamPlayers.archivedAt),
          ),
        )
        .orderBy(asc(schema.teamPlayers.number), asc(schema.teamPlayers.id)),
    ),
    db
      .insert(schema.activeGame)
      .values({
        userId,
        gameId: gameIdSubquery(userId, gameClientId),
        homeTeamId,
      })
      .returning(),
  ]);

  return { game: gamesRows[0], activeGame: activeRows[0] };
}

async function loadActiveGame(db: AppDb, userId: string) {
  return db
    .select()
    .from(schema.activeGame)
    .where(eq(schema.activeGame.userId, userId))
    .get();
}

export async function startGame(
  db: AppDb,
  userId: string,
  input: StartGameInput,
): Promise<{ game: Game; activeGame: ActiveGame }> {
  if (await loadActiveGame(db, userId)) throw new StartGameConflictError();

  const team = await db
    .select()
    .from(schema.teams)
    .where(
      and(
        eq(schema.teams.userId, userId),
        eq(schema.teams.clientId, input.homeTeamId),
      ),
    )
    .get();
  if (!team) throw new StartGameTeamNotFoundError(input.homeTeamId);

  const rosterCountRow = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.teamPlayers)
    .where(
      and(
        eq(schema.teamPlayers.userId, userId),
        eq(schema.teamPlayers.teamId, team.id),
        input.squadIds
          ? inArray(schema.teamPlayers.clientId, input.squadIds)
          : undefined,
        isNull(schema.teamPlayers.archivedAt),
      ),
    )
    .get();
  const playerCount = Number(rosterCountRow?.count ?? 0);
  if (playerCount < MIN_ROSTER_SIZE) {
    throw new StartGameRosterTooSmallError(playerCount);
  }

  if (input.squadIds && input.squadIds.length !== playerCount)
    throw new StartGameConflictError("Squad changed. Refresh the roster.");
  try {
    const { game } = await insertGameAndActiveMarkerAtomic(
      db,
      gameToDbRow(input, userId, team.id),
      userId,
      input.id,
      team.id,
      input.squadIds,
    );
    return {
      game: dbRowToGame(game, input.homeTeamId),
      activeGame: dbRowToActiveGame(game, input.homeTeamId),
    };
  } catch (error) {
    if (isUniqueConstraintError(error) && (await loadActiveGame(db, userId))) {
      throw new StartGameConflictError();
    }
    throw error;
  }
}
