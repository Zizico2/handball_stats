import type {
  ClientId,
  MatchHalf,
  MatchPhase,
  PlayerEvent,
  PlayerEventDraft,
} from "@/datamodel";
import { DISQUALIFICATION_SUSPENSION_COUNT } from "@/lib/disqualifiedPlayers";
import { comparePlayerEventOrder } from "./playerEventOrder";

export { DISQUALIFICATION_SUSPENSION_COUNT };
export const SUSPENSION_DURATION_SECONDS = 120;

export interface ActiveSuspension {
  id: ClientId;
  offenderId: ClientId;
  servedById: ClientId;
  half: MatchHalf;
  ellapsedSeconds: number;
}

export interface SuspensionClockContext {
  matchStatus: MatchPhase | null;
  currentHalfElapsedSeconds: number;
  firstHalfDurationSeconds: number | null;
}

export interface TimedActiveSuspension extends ActiveSuspension {
  remainingSeconds: number;
  isExpired: boolean;
  offenderSuspensionCount: number;
  isThirdSuspension: boolean;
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

export function getPlayerSuspensionCounts(
  events: PlayerEvent[],
): Map<ClientId, number> {
  const counts = new Map<ClientId, number>();
  for (const event of events) {
    if (isSuspensionStart(event)) {
      counts.set(event.playerId, (counts.get(event.playerId) ?? 0) + 1);
    }
  }
  return counts;
}

export function getSuspensionRemainingSeconds(
  suspension: Pick<ActiveSuspension, "half" | "ellapsedSeconds">,
  {
    matchStatus,
    currentHalfElapsedSeconds,
    firstHalfDurationSeconds,
  }: SuspensionClockContext,
): number {
  if (matchStatus === null || matchStatus === "notStarted") {
    return SUSPENSION_DURATION_SECONDS;
  }

  if (matchStatus === "halftime") {
    if (suspension.half !== "firstHalf" || firstHalfDurationSeconds === null) {
      return SUSPENSION_DURATION_SECONDS;
    }
    const elapsed = Math.max(
      0,
      firstHalfDurationSeconds - suspension.ellapsedSeconds,
    );
    return Math.max(0, SUSPENSION_DURATION_SECONDS - elapsed);
  }

  if (matchStatus === suspension.half) {
    const elapsed = Math.max(
      0,
      currentHalfElapsedSeconds - suspension.ellapsedSeconds,
    );
    return Math.max(0, SUSPENSION_DURATION_SECONDS - elapsed);
  }

  if (matchStatus === "secondHalf" && suspension.half === "firstHalf") {
    const elapsedInFirstHalf =
      firstHalfDurationSeconds === null
        ? 0
        : Math.max(0, firstHalfDurationSeconds - suspension.ellapsedSeconds);
    const elapsedInSecondHalf = Math.max(0, currentHalfElapsedSeconds);
    return Math.max(
      0,
      SUSPENSION_DURATION_SECONDS - (elapsedInFirstHalf + elapsedInSecondHalf),
    );
  }

  return SUSPENSION_DURATION_SECONDS;
}

export function formatSuspensionCountdown(remainingSeconds: number): string {
  const clamped = Math.max(0, Math.floor(remainingSeconds));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function getTimedActiveSuspensions(
  events: PlayerEvent[],
  clockContext: SuspensionClockContext,
): TimedActiveSuspension[] {
  const counts = getPlayerSuspensionCounts(events);
  return getActiveSuspensions(events).map((suspension) => {
    const remainingSeconds = getSuspensionRemainingSeconds(
      suspension,
      clockContext,
    );
    const offenderSuspensionCount = counts.get(suspension.offenderId) ?? 1;
    return {
      ...suspension,
      remainingSeconds,
      isExpired: remainingSeconds <= 0,
      offenderSuspensionCount,
      isThirdSuspension:
        offenderSuspensionCount >= DISQUALIFICATION_SUSPENSION_COUNT,
    };
  });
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
