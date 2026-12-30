import { describe, expect, test } from "vitest";
import {
  DISQUALIFICATION_SUSPENSION_COUNT,
  formatSuspensionCountdown,
  getActiveSuspensionPlayerIds,
  getActiveSuspensions,
  getActiveSuspensionsForPlayer,
  getPlayerSuspensionCounts,
  getSuspensionRemainingSeconds,
  getTimedActiveSuspensions,
  SUSPENSION_DURATION_SECONDS,
  suspensionsForPlayer,
  warningParticipant,
} from "@/components/active-game/utils/activeSuspensions";
import type { ClientId, MatchHalf, PlayerEvent } from "@/datamodel";
import { getDisqualifiedPlayerIds } from "@/lib/disqualifiedPlayers";
import { testClientId } from "@/testing/clientId";

const P5 = testClientId(50);
const P7 = testClientId(70);
const P8 = testClientId(80);
const P9 = testClientId(90);
const P12 = testClientId(120);

function suspension(
  id: number,
  offenderId: ClientId,
  servedById = offenderId,
  options?: { half?: MatchHalf; ellapsedSeconds?: number },
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId: offenderId,
    game_id: testClientId(100),
    ellapsed_seconds: options?.ellapsedSeconds ?? id * 10,
    half: options?.half ?? (id % 2 === 0 ? "secondHalf" : "firstHalf"),
    eventType: "twoMinuteSuspension",
    eventGroup: "sanction",
    event: { servedById },
  };
}

function ended(
  id: number,
  suspensionId: number,
  options?: { half?: MatchHalf; ellapsedSeconds?: number },
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId: P7,
    game_id: testClientId(100),
    ellapsed_seconds: options?.ellapsedSeconds ?? id * 10,
    half: options?.half ?? "secondHalf",
    eventType: "twoMinuteSuspensionEnded",
    eventGroup: "sanction",
    event: { suspensionId: testClientId(suspensionId) },
  };
}

describe("active suspensions", () => {
  test("keeps a suspension active until its matching end event", () => {
    const events = [suspension(1, P7, P12), ended(2, 1)];

    expect(getActiveSuspensions(events)).toEqual([]);
    expect(getActiveSuspensionPlayerIds(events)).toEqual(new Set());
  });

  test("marks both offender and serving player", () => {
    const events = [suspension(1, P7, P12), suspension(2, P9)];

    expect(getActiveSuspensionPlayerIds(events)).toEqual(
      new Set([P7, P12, P9]),
    );
    expect(getActiveSuspensionsForPlayer(events, P12)).toHaveLength(1);
    expect(getActiveSuspensionsForPlayer(events, P7)).toHaveLength(1);
  });

  test("supports repeated and unordered events", () => {
    const events = [ended(5, 1), suspension(2, P9), suspension(1, P7, P12)];

    expect(getActiveSuspensions(events).map((item) => item.id)).toEqual([
      testClientId(2),
    ]);
  });

  test("returns suspension metadata for warning details", () => {
    expect(getActiveSuspensions([suspension(3, P7, P12)])).toEqual([
      {
        id: testClientId(3),
        offenderId: P7,
        servedById: P12,
        half: "firstHalf",
        ellapsedSeconds: 30,
      },
    ]);
  });

  test("does not expire during a first-half overrun or halftime", () => {
    const overrunStart = suspension(7, P7, P12);
    overrunStart.ellapsed_seconds = 1905;
    const secondHalfEnd = ended(8, 7);
    secondHalfEnd.half = "secondHalf";
    secondHalfEnd.ellapsed_seconds = 0;

    expect(getActiveSuspensions([overrunStart])).toHaveLength(1);
    expect(getActiveSuspensions([overrunStart, secondHalfEnd])).toEqual([]);
  });

  test("restores and removes warnings as matching events are undone", () => {
    const start = suspension(9, P7, P12);
    const end = ended(10, 9);

    expect(getActiveSuspensions([start, end])).toEqual([]);
    expect(getActiveSuspensions([start])).toHaveLength(1);
    expect(getActiveSuspensions([])).toEqual([]);
  });
});

describe("suspension timing and carryover (IHF 16:5-8)", () => {
  test("counts down remaining time in the same half and stays frozen while paused", () => {
    expect(SUSPENSION_DURATION_SECONDS).toBe(120);
    const s = { half: "firstHalf" as const, ellapsedSeconds: 100 };

    expect(
      getSuspensionRemainingSeconds(s, {
        matchStatus: "firstHalf",
        currentHalfElapsedSeconds: 100,
        firstHalfDurationSeconds: null,
      }),
    ).toBe(120);

    // After 45 seconds of play
    const atPause = getSuspensionRemainingSeconds(s, {
      matchStatus: "firstHalf",
      currentHalfElapsedSeconds: 145,
      firstHalfDurationSeconds: null,
    });
    expect(atPause).toBe(75);

    // While paused, currentHalfElapsedSeconds does not advance -> remaining stays 75
    expect(
      getSuspensionRemainingSeconds(s, {
        matchStatus: "firstHalf",
        currentHalfElapsedSeconds: 145,
        firstHalfDurationSeconds: null,
      }),
    ).toBe(75);

    // Clamps at 0 after 120 seconds
    expect(
      getSuspensionRemainingSeconds(s, {
        matchStatus: "firstHalf",
        currentHalfElapsedSeconds: 260,
        firstHalfDurationSeconds: null,
      }),
    ).toBe(0);
  });

  test("freezes during halftime and carries remaining time into the second half", () => {
    // Issued at 29:00 (1740s), first half ends at 30:00 (1800s) -> 60s served, 60s remaining
    const s = { half: "firstHalf" as const, ellapsedSeconds: 1740 };

    // Frozen at halftime
    expect(
      getSuspensionRemainingSeconds(s, {
        matchStatus: "halftime",
        currentHalfElapsedSeconds: 1800,
        firstHalfDurationSeconds: 1800,
      }),
    ).toBe(60);

    // Second half starts (0s elapsed) -> still 60s remaining
    expect(
      getSuspensionRemainingSeconds(s, {
        matchStatus: "secondHalf",
        currentHalfElapsedSeconds: 0,
        firstHalfDurationSeconds: 1800,
      }),
    ).toBe(60);

    // 25 seconds into second half -> 35s remaining
    expect(
      getSuspensionRemainingSeconds(s, {
        matchStatus: "secondHalf",
        currentHalfElapsedSeconds: 25,
        firstHalfDurationSeconds: 1800,
      }),
    ).toBe(35);

    // 60 seconds into second half -> 0s remaining
    expect(
      getSuspensionRemainingSeconds(s, {
        matchStatus: "secondHalf",
        currentHalfElapsedSeconds: 60,
        firstHalfDurationSeconds: 1800,
      }),
    ).toBe(0);
  });

  test("tracks overlapping suspensions independently across halves", () => {
    const events = [
      suspension(1, P5, P5, { half: "firstHalf", ellapsedSeconds: 1750 }),
      suspension(2, P8, P8, { half: "secondHalf", ellapsedSeconds: 10 }),
    ];

    const timed = getTimedActiveSuspensions(events, {
      matchStatus: "secondHalf",
      currentHalfElapsedSeconds: 30,
      firstHalfDurationSeconds: 1800,
    });

    expect(timed).toHaveLength(2);
    // #5: 50s in 1st half + 30s in 2nd half = 80s elapsed -> 40s remaining
    expect(timed[0]).toMatchObject({
      offenderId: P5,
      remainingSeconds: 40,
      isExpired: false,
      offenderSuspensionCount: 1,
      isThirdSuspension: false,
    });
    // #8: 20s in 2nd half -> 100s remaining
    expect(timed[1]).toMatchObject({
      offenderId: P8,
      remainingSeconds: 100,
      isExpired: false,
      offenderSuspensionCount: 1,
      isThirdSuspension: false,
    });
  });

  test("identifies 3rd suspension disqualification per offender", () => {
    expect(DISQUALIFICATION_SUSPENSION_COUNT).toBe(3);
    const events = [
      suspension(1, P5, P5, { half: "firstHalf", ellapsedSeconds: 100 }),
      ended(2, 1, { half: "firstHalf", ellapsedSeconds: 220 }),
      suspension(3, P5, P5, { half: "firstHalf", ellapsedSeconds: 400 }),
      ended(4, 3, { half: "firstHalf", ellapsedSeconds: 520 }),
      suspension(5, P5, P12, { half: "secondHalf", ellapsedSeconds: 60 }),
    ];

    expect(getPlayerSuspensionCounts(events).get(P5)).toBe(3);
    expect(getPlayerSuspensionCounts(events).get(P12)).toBeUndefined();
    expect(getDisqualifiedPlayerIds(events)).toEqual(new Set([P5]));

    const timed = getTimedActiveSuspensions(events, {
      matchStatus: "secondHalf",
      currentHalfElapsedSeconds: 200,
      firstHalfDurationSeconds: 1800,
    });
    expect(timed).toHaveLength(1);
    expect(timed[0]).toMatchObject({
      offenderId: P5,
      servedById: P12,
      remainingSeconds: 0,
      isExpired: true,
      offenderSuspensionCount: 3,
      isThirdSuspension: true,
    });
  });

  test("formats countdowns in M:SS", () => {
    expect(formatSuspensionCountdown(120)).toBe("2:00");
    expect(formatSuspensionCountdown(65)).toBe("1:05");
    expect(formatSuspensionCountdown(9)).toBe("0:09");
    expect(formatSuspensionCountdown(0)).toBe("0:00");
    expect(formatSuspensionCountdown(-5)).toBe("0:00");
  });
});

test("warns about the incoming player and skips suspension ends", () => {
  const active = getActiveSuspensions([suspension(1, P7, P12)]);
  expect(suspensionsForPlayer(active, P12)).toEqual(active);
  expect(suspensionsForPlayer(active, P7)).toEqual(active);
  expect(
    warningParticipant({
      player: 7,
      eventType: "substitution",
      eventGroup: "substitution",
      event: { playerIn: 12 },
    }),
  ).toBe(12);
  expect(
    warningParticipant({
      player: 7,
      eventType: "yellowCard",
      eventGroup: "sanction",
    }),
  ).toBe(7);
  expect(
    warningParticipant({
      player: 7,
      eventType: "twoMinuteSuspensionEnded",
      eventGroup: "sanction",
      event: { suspensionId: testClientId(1) },
    }),
  ).toBeNull();
});
