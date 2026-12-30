import { describe, expect, test } from "vitest";
import {
  getActiveSuspensionPlayerIds,
  getActiveSuspensions,
  getActiveSuspensionsForPlayer,
  suspensionsForPlayer,
  warningParticipant,
} from "@/components/active-game/utils/activeSuspensions";
import type { ClientId, PlayerEvent } from "@/datamodel";
import { testClientId } from "@/testing/clientId";

const P7 = testClientId(70);
const P9 = testClientId(90);
const P12 = testClientId(120);

function suspension(
  id: number,
  offenderId: ClientId,
  servedById = offenderId,
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId: offenderId,
    game_id: testClientId(100),
    ellapsed_seconds: id * 10,
    half: id % 2 === 0 ? "secondHalf" : "firstHalf",
    eventType: "twoMinuteSuspension",
    eventGroup: "sanction",
    event: { servedById },
  };
}

function ended(id: number, suspensionId: number): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId: P7,
    game_id: testClientId(100),
    ellapsed_seconds: id * 10,
    half: "secondHalf",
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
