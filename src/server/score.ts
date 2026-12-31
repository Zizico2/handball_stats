import { and, eq, inArray, sql } from "drizzle-orm";
import type { ClientId, ScoreCommand } from "@/datamodel";
import type { AppDb } from "@/db";
import { activeGame, games, matchEvents, playerEvents } from "@/db/schema";

// Validate the phase, score floor and active marker in the same statement as the write.
export async function recordScore(
  db: AppDb,
  userId: string,
  gameId: ClientId,
  event: ScoreCommand,
) {
  const now = Date.now();
  const phases =
    event.eventType === "scoreAdjustment" && event.half === "firstHalf"
      ? ["firstHalf", "halftime"]
      : [event.half];
  const deltas = db
    .select({ total: sql<number>`coalesce(sum(${matchEvents.scoreDelta}),0)` })
    .from(matchEvents)
    .where(
      and(
        eq(matchEvents.userId, userId),
        eq(matchEvents.gameId, games.id),
        eq(matchEvents.team, event.team),
      ),
    );
  const goals = db
    .select({ total: sql<number>`count(*)` })
    .from(playerEvents)
    .where(
      and(
        eq(playerEvents.userId, userId),
        eq(playerEvents.gameId, games.id),
        eq(playerEvents.eventType, "shot"),
        eq(playerEvents.shotGoal, true),
      ),
    );
  const result = await db
    .insert(matchEvents)
    .select((qb) =>
      qb
        .select({
          userId: games.userId,
          clientId: sql`${event.id}`.as("client_id"),
          gameId: games.id,
          half: sql`${event.half}`.as("half"),
          ellapsedSeconds:
            sql`cast((${games.clockAccumulatedMs}+max(0,${now}-coalesce(${games.clockRunningSinceMs},${now})))/1000 as integer)`.as(
              "ellapsed_seconds",
            ),
          eventType: sql`${event.eventType}`.as("event_type"),
          team: sql`${event.team}`.as("team"),
          scoreDelta: sql`${event.scoreDelta}`.as("score_delta"),
          note: sql`${event.note ?? null}`.as("note"),
        })
        .from(games)
        .innerJoin(
          activeGame,
          and(
            eq(activeGame.userId, games.userId),
            eq(activeGame.gameId, games.id),
          ),
        )
        .where(
          and(
            eq(games.userId, userId),
            eq(games.clientId, gameId),
            inArray(games.clockPhase, phases),
            event.scoreDelta === -1
              ? sql`(${deltas}) + ${event.team === "us" ? sql`(${goals})` : 0} > 0`
              : undefined,
          ),
        ),
    )
    .onConflictDoNothing()
    .returning();
  if (result.length) return true;
  return Boolean(
    await db
      .select({ id: matchEvents.id })
      .from(matchEvents)
      .innerJoin(
        games,
        and(
          eq(games.userId, matchEvents.userId),
          eq(games.id, matchEvents.gameId),
        ),
      )
      .where(
        and(
          eq(matchEvents.userId, userId),
          eq(games.clientId, gameId),
          eq(matchEvents.clientId, event.id),
        ),
      )
      .get(),
  );
}
