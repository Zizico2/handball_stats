import type { ClientId, GameEvent, GameLineup } from "@/datamodel";
import { DISQUALIFICATION_SUSPENSION_COUNT } from "@/lib/disqualifiedPlayers";
import { comparePlayerEventOrder } from "./playerEventOrder";

interface TrackedSuspension {
  offenderId: ClientId;
  servedById: ClientId;
  wasOnCourt: boolean;
  subbedOut: boolean;
  ended: boolean;
}

export function getActivePlayers(
  events: readonly GameEvent[],
  lineups: readonly GameLineup[] = [],
): Set<ClientId> {
  const active = new Set<ClientId>();
  const disqualified = new Set<ClientId>();
  const suspensionCounts = new Map<ClientId, number>();
  const suspensionsById = new Map<ClientId, TrackedSuspension>();

  const firstHalfLineup =
    lineups.find((lineup) => lineup.half === "firstHalf")?.playerIds ?? [];
  const secondHalfLineup =
    lineups.find((lineup) => lineup.half === "secondHalf")?.playerIds ?? [];

  for (const playerId of firstHalfLineup) {
    active.add(playerId);
  }

  const sorted = [...events].sort(comparePlayerEventOrder);
  const firstHalfEvents = sorted.filter((event) => event.half === "firstHalf");
  const secondHalfEvents = sorted.filter(
    (event) => event.half === "secondHalf",
  );

  const applyEvent = (event: GameEvent) => {
    if (event.eventType === "redCard") {
      disqualified.add(event.playerId);
      active.delete(event.playerId);
    } else if (event.eventType === "substitution") {
      active.delete(event.playerId);
      if (!disqualified.has(event.event.playerInId)) {
        active.add(event.event.playerInId);
      }
      for (const suspension of suspensionsById.values()) {
        if (!suspension.ended && suspension.servedById === event.playerId) {
          suspension.subbedOut = true;
        }
      }
    } else if (event.eventType === "twoMinuteSuspension") {
      const count = (suspensionCounts.get(event.playerId) ?? 0) + 1;
      suspensionCounts.set(event.playerId, count);
      if (count >= DISQUALIFICATION_SUSPENSION_COUNT) {
        disqualified.add(event.playerId);
        active.delete(event.playerId);
      }
      const servedById = event.event.servedById;
      const alreadyServingFromCourt = Array.from(suspensionsById.values()).some(
        (other) =>
          !other.ended && other.servedById === servedById && other.wasOnCourt,
      );
      suspensionsById.set(event.id, {
        offenderId: event.playerId,
        servedById,
        wasOnCourt: active.has(servedById) || alreadyServingFromCourt,
        subbedOut: false,
        ended: false,
      });
      active.delete(servedById);
    } else if (event.eventType === "twoMinuteSuspensionEnded") {
      const suspension = suspensionsById.get(event.event.suspensionId);
      if (!suspension || suspension.ended) {
        continueReturn();
        return;
      }
      suspension.ended = true;

      const hasOtherActiveSuspension = Array.from(
        suspensionsById.values(),
      ).some(
        (other) => !other.ended && other.servedById === suspension.servedById,
      );

      if (
        suspension.wasOnCourt &&
        !suspension.subbedOut &&
        !disqualified.has(suspension.servedById) &&
        !hasOtherActiveSuspension
      ) {
        active.add(suspension.servedById);
      }
    }
  };

  function continueReturn() {}

  for (const event of firstHalfEvents) {
    applyEvent(event);
  }

  if (secondHalfLineup.length > 0) {
    active.clear();
    for (const playerId of secondHalfLineup) {
      if (!disqualified.has(playerId)) {
        active.add(playerId);
      }
    }
  }

  for (const event of secondHalfEvents) {
    applyEvent(event);
  }

  return active;
}
