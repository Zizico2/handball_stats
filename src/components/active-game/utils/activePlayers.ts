import type { ClientId, PlayerEvent } from "@/datamodel";
import { DISQUALIFICATION_SUSPENSION_COUNT } from "@/lib/disqualifiedPlayers";
import { comparePlayerEventOrder } from "./playerEventOrder";

interface TrackedSuspension {
  offenderId: ClientId;
  servedById: ClientId;
  wasOnCourt: boolean;
  subbedOut: boolean;
  ended: boolean;
}

export function getActivePlayers(events: PlayerEvent[]): Set<ClientId> {
  const active = new Set<ClientId>();
  const disqualified = new Set<ClientId>();
  const suspensionCounts = new Map<ClientId, number>();
  const suspensionsById = new Map<ClientId, TrackedSuspension>();
  const sorted = [...events].sort(comparePlayerEventOrder);
  let clearedForSecondHalf = false;

  for (const event of sorted) {
    if (event.eventType === "redCard") {
      disqualified.add(event.playerId);
      active.delete(event.playerId);
    } else if (event.eventType === "startingPlayer") {
      if (event.half === "secondHalf" && !clearedForSecondHalf) {
        active.clear();
        clearedForSecondHalf = true;
      }
      if (!disqualified.has(event.playerId)) {
        active.add(event.playerId);
      }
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
        continue;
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
  }

  return active;
}
