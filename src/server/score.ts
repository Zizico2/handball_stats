import { and, eq, inArray, sql } from "drizzle-orm";
import type { ClientId, ScoreCommand } from "@/datamodel";
import type { AppDb } from "@/db";
import { activeGame, gameEvents, games } from "@/db/schema";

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
    .select({ total: sql<number>`coalesce(sum(${gameEvents.scoreDelta}),0)` })
    .from(gameEvents)
    .where(
      and(
        eq(gameEvents.userId, userId),
        eq(gameEvents.gameId, games.id),
        eq(gameEvents.team, event.team),
        inArray(gameEvents.eventType, ["opponentGoal", "scoreAdjustment"]),
      ),
    );
  const goals = db
    .select({ total: sql<number>`count(*)` })
    .from(gameEvents)
    .where(
      and(
        eq(gameEvents.userId, userId),
        eq(gameEvents.gameId, games.id),
        eq(gameEvents.eventType, "shot"),
        eq(gameEvents.shotOutcome, "goal"),
      ),
    );

  const result = await db
    .insert(gameEvents)
    .select((qb) =>
      qb
        .select({
          userId: games.userId,
          clientId: sql`${event.id}`.as("client_id"),
          gameId: games.id,
          half: sql`${event.half}`.as("half"),
          elapsedSeconds:
            sql`cast((${games.clockAccumulatedMs}+max(0,${now}-coalesce(${games.clockRunningSinceMs},${now})))/1000 as integer)`.as(
              "elapsed_seconds",
            ),
          eventType: sql`${event.eventType}`.as("event_type"),
          team: sql`${event.team}`.as("team"),
          playerId: sql`NULL`.as("player_id"),
          shotOutcome: sql`NULL`.as("shot_outcome"),
          shotSituation: sql`NULL`.as("shot_situation"),
          shotZone: sql`NULL`.as("shot_zone"),
          shotAim: sql`NULL`.as("shot_aim"),
          substitutionPlayerInId: sql`NULL`.as("substitution_player_in_id"),
          suspensionServedById: sql`NULL`.as("suspension_served_by_id"),
          suspensionEndedSuspensionId: sql`NULL`.as(
            "suspension_ended_suspension_id",
          ),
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
      .select({ id: gameEvents.id })
      .from(gameEvents)
      .innerJoin(
        games,
        and(
          eq(games.userId, gameEvents.userId),
          eq(games.id, gameEvents.gameId),
        ),
      )
      .where(
        and(
          eq(gameEvents.userId, userId),
          eq(games.clientId, gameId),
          eq(gameEvents.clientId, event.id),
        ),
      )
      .get(),
  );
}
