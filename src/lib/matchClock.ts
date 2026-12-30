import type { MatchClock, MatchHalf } from "@/datamodel";

export function elapsedMs(
  clock: Pick<MatchClock, "accumulatedMs" | "runningSinceMs">,
  nowMs: number,
): number {
  if (clock.runningSinceMs === null) return clock.accumulatedMs;
  // A reading taken just before the run began must not move the clock back.
  return clock.accumulatedMs + Math.max(0, nowMs - clock.runningSinceMs);
}

export function elapsedSeconds(clock: MatchClock, nowMs: number): number {
  return Math.floor(elapsedMs(clock, nowMs) / 1000);
}

/** The half that accepts events and pauses, or null outside play. */
export function activeHalf(clock: MatchClock): MatchHalf | null {
  return clock.phase === "firstHalf" || clock.phase === "secondHalf"
    ? clock.phase
    : null;
}
