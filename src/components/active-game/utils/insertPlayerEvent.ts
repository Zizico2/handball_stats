import z from "zod";
import type { AppCollections } from "@/collections";
import {
  type ClientId,
  type PlayerEvent,
  playerEventSchema,
  type TeamPlayer,
} from "@/datamodel";

type PlayerEventCollections = Pick<AppCollections, "playerEventsCollection">;

export type PersistableWrite = {
  event: PlayerEvent;
  when: (state: "settled") => Promise<unknown>;
};

function attachPlayerIds(
  event: PlayerEvent,
  players?: ReadonlyArray<Pick<TeamPlayer, "id" | "number">>,
): PlayerEvent {
  if (!players || players.length === 0) {
    return event;
  }

  const idByNumber = new Map(players.map((p) => [p.number, p.id]));
  const playerId = event.playerId ?? idByNumber.get(event.player);

  if (event.eventType === "substitution") {
    const playerInId =
      event.event.playerInId ?? idByNumber.get(event.event.playerIn);
    return {
      ...event,
      ...(playerId !== undefined ? { playerId } : {}),
      event: {
        ...event.event,
        ...(playerInId !== undefined ? { playerInId } : {}),
      },
    };
  }

  if (event.eventType === "twoMinuteSuspension") {
    const servedById =
      event.event.servedById ?? idByNumber.get(event.event.servedBy);
    return {
      ...event,
      ...(playerId !== undefined ? { playerId } : {}),
      event: {
        ...event.event,
        ...(servedById !== undefined ? { servedById } : {}),
      },
    };
  }

  return {
    ...event,
    ...(playerId !== undefined ? { playerId } : {}),
  };
}

export function insertPlayerEvent(
  collections: PlayerEventCollections,
  partialEvent: unknown,
  players?: ReadonlyArray<Pick<TeamPlayer, "id" | "number">>,
): PersistableWrite {
  try {
    const parsedEvent = attachPlayerIds(
      playerEventSchema.parse(partialEvent),
      players,
    );
    const transaction = collections.playerEventsCollection.insert(parsedEvent);
    return {
      event: parsedEvent,
      when: (state) => transaction.when(state),
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error("Validation error:", error.issues);
    } else {
      console.error("Failed to insert player event:", error);
    }
    throw error;
  }
}

export async function awaitPlayerEventPersistence(
  collections: PlayerEventCollections,
  tx: PersistableWrite,
): Promise<void> {
  try {
    await tx.when("settled");
  } catch (error) {
    try {
      await collections.playerEventsCollection.utils.refetch();
      const persisted = collections.playerEventsCollection.get(tx.event.id);
      if (persisted && hasSamePlayerEventIntent(persisted, tx.event)) {
        return;
      }
    } catch (reconcileError) {
      console.error(
        "Failed to reconcile player event persistence",
        reconcileError,
      );
    }
    throw error;
  }
}

export async function awaitPlayerEventDeletionPersistence(
  collections: PlayerEventCollections,
  tx: { when: (state: "settled") => Promise<unknown> },
  eventId: ClientId,
): Promise<void> {
  try {
    await tx.when("settled");
  } catch (error) {
    try {
      await collections.playerEventsCollection.utils.refetch();
      if (collections.playerEventsCollection.get(eventId) === undefined) {
        return;
      }
    } catch (reconcileError) {
      console.error(
        "Failed to reconcile player event deletion",
        reconcileError,
      );
    }
    throw error;
  }
}

function optionalIdMatches(
  actual: ClientId | null | undefined,
  expected: ClientId | null | undefined,
) {
  return expected == null || actual === expected;
}

function hasSamePlayerEventIntent(actual: PlayerEvent, expected: PlayerEvent) {
  if (
    actual.id !== expected.id ||
    actual.game_id !== expected.game_id ||
    actual.player !== expected.player ||
    !optionalIdMatches(actual.playerId, expected.playerId) ||
    actual.half !== expected.half ||
    actual.eventType !== expected.eventType ||
    actual.eventGroup !== expected.eventGroup
  ) {
    return false;
  }

  if (
    actual.eventType === "substitution" &&
    expected.eventType === "substitution"
  ) {
    return (
      actual.event.playerIn === expected.event.playerIn &&
      optionalIdMatches(actual.event.playerInId, expected.event.playerInId)
    );
  }

  if (
    actual.eventType === "twoMinuteSuspension" &&
    expected.eventType === "twoMinuteSuspension"
  ) {
    return (
      actual.event.servedBy === expected.event.servedBy &&
      optionalIdMatches(actual.event.servedById, expected.event.servedById)
    );
  }

  return (
    JSON.stringify("event" in actual ? actual.event : null) ===
    JSON.stringify("event" in expected ? expected.event : null)
  );
}
