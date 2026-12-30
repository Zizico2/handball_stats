import { describe, expect, test } from "vitest";
import type { MatchClock } from "@/datamodel";
import { activeHalf, elapsedSeconds } from "@/lib/matchClock";

const running: MatchClock = {
  phase: "firstHalf",
  accumulatedMs: 600_000,
  runningSinceMs: 645_000,
  firstHalfDurationMs: null,
  version: 3,
};

describe("match clock", () => {
  test("adds the current run to earlier play time", () => {
    expect(elapsedSeconds(running, 646_000)).toBe(601);
  });

  test("does not jump back when the last reading predates a resume", () => {
    expect(elapsedSeconds(running, 600_400)).toBe(600);
  });

  test("stands still while stopped", () => {
    const stopped = { ...running, runningSinceMs: null };
    expect(elapsedSeconds(stopped, 9_000_000)).toBe(600);
  });

  test("has no active half outside play", () => {
    expect(activeHalf(running)).toBe("firstHalf");
    expect(activeHalf({ ...running, phase: "halftime" })).toBeNull();
    expect(activeHalf({ ...running, phase: "notStarted" })).toBeNull();
  });
});
