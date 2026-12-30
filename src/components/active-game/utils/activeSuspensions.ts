import type {
  ClientId,
  MatchHalf,
  PlayerEvent,
  PlayerEventDraft,
} from "@/datamodel";
import { comparePlayerEventOrder } from "./playerEventOrder";

export interface ActiveSuspension {
  id: ClientId;
  offenderId: ClientId;
  servedById: ClientId;
  half: MatchHalf;
  ellapsedSeconds: number;
}

function isSuspensionStart(
  event: PlayerEvent,
): event is Extract<PlayerEvent, { eventType: "twoMinuteSuspension" }> {
  return event.eventType === "twoMinuteSuspension";
}

function isSuspensionEnd(
  event: PlayerEvent,
): event is Extract<PlayerEvent, { eventType: "twoMinuteSuspensionEnded" }> {
  return event.eventType === "twoMinuteSuspensionEnded";
}

export function getActiveSuspensions(
  events: PlayerEvent[],
): ActiveSuspension[] {
  const endedSuspensionIds = new Set(
    events.filter(isSuspensionEnd).map((event) => event.event.suspensionId),
  );

  return events
    .filter(
      (
        event,
      ): event is Extract<PlayerEvent, { eventType: "twoMinuteSuspension" }> =>
        isSuspensionStart(event) && !endedSuspensionIds.has(event.id),
    )
    .sort(comparePlayerEventOrder)
    .map((event) => ({
      id: event.id,
      offenderId: event.playerId,
      servedById: event.event.servedById,
      half: event.half,
      ellapsedSeconds: event.ellapsed_seconds,
    }));
}

export function getActiveSuspensionsForPlayer(
  events: PlayerEvent[],
  playerId: ClientId,
): ActiveSuspension[] {
  return suspensionsForPlayer(getActiveSuspensions(events), playerId);
}

export function warningParticipant(draft: PlayerEventDraft) {
  if (draft.eventType === "twoMinuteSuspensionEnded") return null;
  return draft.eventType === "substitution"
    ? draft.event.playerIn
    : draft.player;
}

export function suspensionsForPlayer(
  suspensions: ActiveSuspension[],
  playerId: ClientId,
) {
  return suspensions.filter(
    (suspension) =>
      suspension.offenderId === playerId || suspension.servedById === playerId,
  );
}

export function getActiveSuspensionPlayerIds(
  events: PlayerEvent[],
): Set<ClientId> {
  const playerIds = new Set<ClientId>();
  for (const suspension of getActiveSuspensions(events)) {
    playerIds.add(suspension.offenderId);
    playerIds.add(suspension.servedById);
  }
  return playerIds;
}
