import z from "zod";
import type { AppCollections } from "@/collections";
import {
  type ClientId,
  type GameEvent,
  isPlayerGameEvent,
  type PlayerEvent,
  playerEventSchema,
} from "@/datamodel";
import {
  isStaleMatchConflictError,
  type MatchSyncCollections,
  refreshActiveMatchCollections,
} from "@/lib/activeMatchSync";

type GameEventCollections = Pick<AppCollections, "gameEventsCollection">;

export type PersistableWrite = {
  event: PlayerEvent;
  when: (state: "settled") => Promise<unknown>;
};

export function insertPlayerEvent(
  collections: GameEventCollections,
  partialEvent: unknown,
): PersistableWrite {
  try {
    const parsedEvent = playerEventSchema.parse(partialEvent);
    const transaction = collections.gameEventsCollection.insert(parsedEvent);
    return {
      event: parsedEvent,
      when: (state) => transaction.when(state),
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error("Validation error:", error.issues);
    } else {
      console.error("Failed to insert game event:", error);
    }
    throw error;
  }
}

export async function awaitPlayerEventPersistence(
  collections: MatchSyncCollections,
  tx: PersistableWrite,
): Promise<void> {
  try {
    await tx.when("settled");
  } catch (error) {
    if (isStaleMatchConflictError(error)) {
      try {
        await refreshActiveMatchCollections(collections);
      } catch (reconcileError) {
        console.error(
          "Failed to refresh match state after stale event conflict",
          reconcileError,
        );
      }
      throw error;
    }

    try {
      await collections.gameEventsCollection.utils.refetch();
      const persisted = collections.gameEventsCollection.get(tx.event.id);
      if (
        persisted &&
        isPlayerGameEvent(persisted) &&
        hasSamePlayerEventIntent(persisted, tx.event)
      ) {
        return;
      }
    } catch (reconcileError) {
      console.error(
        "Failed to reconcile game event persistence",
        reconcileError,
      );
    }
    throw error;
  }
}

export async function awaitPlayerEventDeletionPersistence(
  collections: MatchSyncCollections,
  tx: { when: (state: "settled") => Promise<unknown> },
  eventId: ClientId,
): Promise<void> {
  try {
    await tx.when("settled");
  } catch (error) {
    if (isStaleMatchConflictError(error)) {
      try {
        await refreshActiveMatchCollections(collections);
      } catch (reconcileError) {
        console.error(
          "Failed to refresh match state after stale delete conflict",
          reconcileError,
        );
      }
      throw error;
    }

    try {
      await collections.gameEventsCollection.utils.refetch();
      if (collections.gameEventsCollection.get(eventId) === undefined) {
        return;
      }
    } catch (reconcileError) {
      console.error("Failed to reconcile game event deletion", reconcileError);
    }
    throw error;
  }
}

function hasSamePlayerEventIntent(actual: PlayerEvent, expected: PlayerEvent) {
  return (
    actual.id === expected.id &&
    actual.gameId === expected.gameId &&
    actual.playerId === expected.playerId &&
    actual.half === expected.half &&
    actual.eventType === expected.eventType &&
    JSON.stringify("event" in actual ? actual.event : null) ===
      JSON.stringify("event" in expected ? expected.event : null)
  );
}

export type { GameEvent };
