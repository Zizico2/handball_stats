import type {
  ClientId,
  GameEvent,
  MatchHalf,
  MatchPhase,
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
  elapsedSeconds: number;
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
  event: GameEvent,
): event is Extract<GameEvent, { eventType: "twoMinuteSuspension" }> {
  return event.eventType === "twoMinuteSuspension";
}

function isSuspensionEnd(
  event: GameEvent,
): event is Extract<GameEvent, { eventType: "twoMinuteSuspensionEnded" }> {
  return event.eventType === "twoMinuteSuspensionEnded";
}

export function getActiveSuspensions(
  events: readonly GameEvent[],
): ActiveSuspension[] {
  const endedSuspensionIds = new Set(
    events.filter(isSuspensionEnd).map((event) => event.event.suspensionId),
  );

  return events
    .filter(
      (
        event,
      ): event is Extract<GameEvent, { eventType: "twoMinuteSuspension" }> =>
        isSuspensionStart(event) && !endedSuspensionIds.has(event.id),
    )
    .sort(comparePlayerEventOrder)
    .map((event) => ({
      id: event.id,
      offenderId: event.playerId,
      servedById: event.event.servedById,
      half: event.half,
      elapsedSeconds: event.elapsedSeconds,
    }));
}

export function getPlayerSuspensionCounts(
  events: readonly GameEvent[],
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
  suspension: Pick<ActiveSuspension, "half" | "elapsedSeconds">,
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
      firstHalfDurationSeconds - suspension.elapsedSeconds,
    );
    return Math.max(0, SUSPENSION_DURATION_SECONDS - elapsed);
  }

  if (matchStatus === suspension.half) {
    const elapsed = Math.max(
      0,
      currentHalfElapsedSeconds - suspension.elapsedSeconds,
    );
    return Math.max(0, SUSPENSION_DURATION_SECONDS - elapsed);
  }

  if (matchStatus === "secondHalf" && suspension.half === "firstHalf") {
    const elapsedInFirstHalf =
      firstHalfDurationSeconds === null
        ? 0
        : Math.max(0, firstHalfDurationSeconds - suspension.elapsedSeconds);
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
  events: readonly GameEvent[],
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
  events: readonly GameEvent[],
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

export function getActiveSuspensionPlayerIds(
  events: readonly GameEvent[],
): Set<ClientId> {
  const playerIds = new Set<ClientId>();
  for (const suspension of getActiveSuspensions(events)) {
    playerIds.add(suspension.offenderId);
    playerIds.add(suspension.servedById);
  }
  return playerIds;
}

export function suspensionsForPlayer(
  suspensions: readonly ActiveSuspension[],
  playerId: ClientId,
): ActiveSuspension[] {
  return suspensions.filter(
    (suspension) =>
      suspension.offenderId === playerId || suspension.servedById === playerId,
  );
}

export function suspensionsForVoiceDraft(
  draft: PlayerEventDraft,
  suspensions: readonly ActiveSuspension[],
  playerNumberById: ReadonlyMap<ClientId, number>,
): ActiveSuspension[] {
  if (draft.eventType === "twoMinuteSuspensionEnded") {
    return [];
  }
  const involvedNumbers = new Set<number>([draft.player]);
  if (draft.eventType === "substitution") {
    involvedNumbers.add(draft.event.playerIn);
  } else if (draft.eventType === "twoMinuteSuspension") {
    involvedNumbers.add(draft.event.servedBy);
  }
  return suspensions.filter((suspension) => {
    const offenderNum = playerNumberById.get(suspension.offenderId);
    const serverNum = playerNumberById.get(suspension.servedById);
    return (
      (offenderNum !== undefined && involvedNumbers.has(offenderNum)) ||
      (serverNum !== undefined && involvedNumbers.has(serverNum))
    );
  });
}
