import type { ClientId, PlayerEvent } from "@/datamodel";
import { DISQUALIFICATION_SUSPENSION_COUNT } from "./activeSuspensions";
import { comparePlayerEventOrder } from "./playerEventOrder";

interface TrackedSuspension {
  offender: number;
  servedBy: number;
  wasOnCourt: boolean;
  subbedOut: boolean;
  ended: boolean;
}

export function getActivePlayers(events: PlayerEvent[]): Set<number> {
  const active = new Set<number>();
  const sorted = [...events].sort(comparePlayerEventOrder);
  const suspensionCounts = new Map<number, number>();
  const suspensionsById = new Map<ClientId, TrackedSuspension>();
  let clearedForSecondHalf = false;

  for (const event of sorted) {
    if (event.eventType === "startingPlayer") {
      if (event.half === "secondHalf" && !clearedForSecondHalf) {
        active.clear();
        clearedForSecondHalf = true;
      }
      active.add(event.player);
    } else if (event.eventType === "substitution") {
      active.delete(event.player);
      active.add(event.event.playerIn);
      for (const suspension of suspensionsById.values()) {
        if (!suspension.ended && suspension.servedBy === event.player) {
          suspension.subbedOut = true;
        }
      }
    } else if (event.eventType === "twoMinuteSuspension") {
      const count = (suspensionCounts.get(event.player) ?? 0) + 1;
      suspensionCounts.set(event.player, count);
      const servedBy = event.event.servedBy;
      const alreadyServingFromCourt = Array.from(suspensionsById.values()).some(
        (other) =>
          !other.ended && other.servedBy === servedBy && other.wasOnCourt,
      );
      suspensionsById.set(event.id, {
        offender: event.player,
        servedBy,
        wasOnCourt: active.has(servedBy) || alreadyServingFromCourt,
        subbedOut: false,
        ended: false,
      });
      active.delete(servedBy);
    } else if (event.eventType === "twoMinuteSuspensionEnded") {
      const suspension = suspensionsById.get(event.event.suspensionId);
      if (!suspension || suspension.ended) {
        continue;
      }
      suspension.ended = true;

      const serverDisqualified =
        (suspensionCounts.get(suspension.servedBy) ?? 0) >=
        DISQUALIFICATION_SUSPENSION_COUNT;
      const hasOtherActiveSuspension = Array.from(
        suspensionsById.values(),
      ).some((other) => !other.ended && other.servedBy === suspension.servedBy);

      if (
        suspension.wasOnCourt &&
        !suspension.subbedOut &&
        !serverDisqualified &&
        !hasOtherActiveSuspension
      ) {
        active.add(suspension.servedBy);
      }
    }
  }

  return active;
}
