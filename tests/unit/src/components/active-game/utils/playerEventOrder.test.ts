import { describe, expect, test } from "vitest";
import { comparePlayerEventOrder } from "@/components/active-game/utils/playerEventOrder";
import type { PlayerEvent } from "@/datamodel";
import { testClientId } from "@/testing/clientId";

function event(id: number, sequence: number | null): PlayerEvent {
  return {
    id: testClientId(id),
    sequence,
    team: "us",
    playerId: testClientId(7),
    gameId: testClientId(100),
    elapsedSeconds: 0,
    half: "firstHalf",
    eventType: "lostBall",
  };
}

describe("comparePlayerEventOrder", () => {
  test("sorts unordered persisted events by server sequence", () => {
    const events = [event(30, 30), event(10, 10), event(20, 20)];

    expect(
      events.toSorted(comparePlayerEventOrder).map((item) => item.sequence),
    ).toEqual([10, 20, 30]);
  });

  test("places optimistic events after all persisted events", () => {
    const events = [event(3, null), event(2, 20), event(1, 10)];

    expect(
      events.toSorted(comparePlayerEventOrder).map((item) => item.id),
    ).toEqual([testClientId(1), testClientId(2), testClientId(3)]);
  });

  test("uses client UUIDs only to make optimistic ties deterministic", () => {
    const events = [event(3, null), event(1, null), event(2, null)];

    expect(
      events.toSorted(comparePlayerEventOrder).map((item) => item.id),
    ).toEqual([testClientId(1), testClientId(2), testClientId(3)]);
  });
});
