import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  type SQL,
  sql,
} from "drizzle-orm";
import type {
  ActiveGame,
  ClientId,
  MatchClockCommand,
  MatchPhase,
} from "@/datamodel";
import { type AppDb, dbRowToActiveGame, dbRowToMatchEvent } from "@/db";
import * as schema from "@/db/schema";

const { games } = schema;

function selectActiveGame(db: AppDb, userId: string) {
  return db
    .select({
      event: schema.matchEvents,
      game: games,
      teamClientId: schema.teams.clientId,
    })
    .from(schema.activeGame)
    .innerJoin(
      games,
      and(
        eq(games.userId, schema.activeGame.userId),
        eq(games.id, schema.activeGame.gameId),
      ),
    )
    .innerJoin(
      schema.teams,
      and(
        eq(schema.teams.userId, schema.activeGame.userId),
        eq(schema.teams.id, schema.activeGame.homeTeamId),
      ),
    )
    .leftJoin(
      schema.matchEvents,
      and(
        eq(schema.matchEvents.userId, games.userId),
        eq(schema.matchEvents.gameId, games.id),
      ),
    )
    .where(eq(schema.activeGame.userId, userId))
    .orderBy(schema.matchEvents.id);
}

function toActiveGame(
  rows: Awaited<ReturnType<typeof selectActiveGame>>,
): ActiveGame | null {
  const row = rows.at(0);
  if (!row) return null;
  const game = dbRowToActiveGame(row.game, row.teamClientId);
  if (row.event)
    game.matchEvents = rows.flatMap((r) =>
      r.event ? [dbRowToMatchEvent(r.event)] : [],
    );
  return game;
}

export async function loadActiveGame(
  db: AppDb,
  userId: string,
): Promise<ActiveGame | null> {
  return toActiveGame(await selectActiveGame(db, userId));
}

interface ClockTransition {
  from: MatchPhase[];
  /** Extra condition on the current row. */
  when?: SQL;
  set: {
    clockPhase?: MatchPhase;
    clockAccumulatedMs?: number | SQL;
    clockRunningSinceMs: number | null;
    firstHalfDurationMs?: number | null | SQL;
  };
}

function transitionFor(
  command: MatchClockCommand,
  nowMs: number,
): ClockTransition {
  // Function instances can disagree slightly on the time, so never subtract.
  const accumulated = sql`${games.clockAccumulatedMs} + max(0, ${nowMs} - coalesce(${games.clockRunningSinceMs}, ${nowMs}))`;
  switch (command.type) {
    case "startFirstHalf":
      return {
        from: ["notStarted"],
        set: {
          clockPhase: "firstHalf",
          clockAccumulatedMs: 0,
          clockRunningSinceMs: nowMs,
          firstHalfDurationMs: null,
        },
      };
    case "startHalftime":
      return {
        from: ["firstHalf"],
        set: {
          clockPhase: "halftime",
          clockAccumulatedMs: accumulated,
          clockRunningSinceMs: null,
          firstHalfDurationMs: accumulated,
        },
      };
    case "returnToFirstHalf":
      return {
        from: ["halftime"],
        set: {
          clockPhase: "firstHalf",
          clockRunningSinceMs: null,
          firstHalfDurationMs: null,
        },
      };
    case "startSecondHalf":
      return {
        from: ["firstHalf", "halftime"],
        set: {
          clockPhase: "secondHalf",
          clockAccumulatedMs: 0,
          clockRunningSinceMs: nowMs,
          firstHalfDurationMs: sql`coalesce(${games.firstHalfDurationMs}, ${accumulated})`,
        },
      };
    case "adjust":
      return {
        from: [command.phase],
        when: and(
          isNull(games.clockRunningSinceMs),
          eq(games.clockVersion, command.version),
        ),
        set: {
          clockRunningSinceMs: null,
          clockAccumulatedMs: command.seconds * 1000,
          ...(command.phase === "halftime"
            ? { firstHalfDurationMs: command.seconds * 1000 }
            : {}),
        },
      };
    case "pause":
      return {
        from: [command.half],
        when: isNotNull(games.clockRunningSinceMs),
        set: { clockAccumulatedMs: accumulated, clockRunningSinceMs: null },
      };
    case "resume":
      return {
        from: [command.half],
        when: isNull(games.clockRunningSinceMs),
        set: { clockRunningSinceMs: nowMs },
      };
  }
}

/**
 * Applies a command with one conditional update. Repeated and outdated commands
 * change nothing and return the current state for the client to adopt.
 */
export async function applyMatchClockCommand(
  db: AppDb,
  userId: string,
  gameId: ClientId,
  command: MatchClockCommand,
  nowMs: number,
): Promise<{ applied: boolean; activeGame: ActiveGame | null }> {
  const { from, when, set } = transitionFor(command, nowMs);
  const whereTargetGame = () =>
    and(
      eq(games.userId, userId),
      eq(games.clientId, gameId),
      inArray(
        games.id,
        db
          .select({ id: schema.activeGame.gameId })
          .from(schema.activeGame)
          .where(eq(schema.activeGame.userId, userId)),
      ),
      inArray(games.clockPhase, from),
      when,
    );

  const updateGame = db
    .update(games)
    .set({ ...set, clockVersion: sql`${games.clockVersion} + 1` })
    .where(whereTargetGame())
    .returning({ id: games.id });

  if (command.type === "returnToFirstHalf") {
    const [, updated, current] = await db.batch([
      db
        .delete(schema.playerEvents)
        .where(
          and(
            eq(schema.playerEvents.userId, userId),
            eq(schema.playerEvents.half, "secondHalf"),
            eq(schema.playerEvents.eventType, "startingPlayer"),
            inArray(
              schema.playerEvents.gameId,
              db.select({ id: games.id }).from(games).where(whereTargetGame()),
            ),
          ),
        ),
      updateGame,
      selectActiveGame(db, userId),
    ]);
    return { applied: updated.length > 0, activeGame: toActiveGame(current) };
  }

  const [updated, current] = await db.batch([
    updateGame,
    selectActiveGame(db, userId),
  ]);
  return { applied: updated.length > 0, activeGame: toActiveGame(current) };
}
