import { describe, expect, test } from "vitest";
import { getActivePlayers } from "@/components/active-game/utils/activePlayers";
import type { PlayerEvent } from "@/datamodel";
import { testClientId } from "@/testing/clientId";

function starter(
  id: number,
  player: number,
  half: "firstHalf" | "secondHalf" = "firstHalf",
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    player,
    game_id: testClientId(100),
    ellapsed_seconds: 0,
    half,
    eventType: "startingPlayer",
    eventGroup: "substitution",
  };
}

function substitution(
  id: number,
  player: number,
  playerIn: number,
  half: "firstHalf" | "secondHalf" = "firstHalf",
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    player,
    game_id: testClientId(100),
    ellapsed_seconds: 30,
    half,
    eventType: "substitution",
    eventGroup: "substitution",
    event: { playerIn },
  };
}

function suspension(
  id: number,
  offender: number,
  servedBy = offender,
  half: "firstHalf" | "secondHalf" = "firstHalf",
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    player: offender,
    game_id: testClientId(100),
    ellapsed_seconds: id * 10,
    half,
    eventType: "twoMinuteSuspension",
    eventGroup: "sanction",
    event: { servedBy },
  };
}

function suspensionEnded(
  id: number,
  suspensionId: number,
  player: number,
  half: "firstHalf" | "secondHalf" = "firstHalf",
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    player,
    game_id: testClientId(100),
    ellapsed_seconds: id * 10,
    half,
    eventType: "twoMinuteSuspensionEnded",
    eventGroup: "sanction",
    event: { suspensionId: testClientId(suspensionId) },
  };
}

function shot(id: number, player: number): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    player,
    game_id: testClientId(100),
    ellapsed_seconds: 15,
    half: "firstHalf",
    eventType: "shot",
    eventGroup: "attack",
    event: {
      goal: false,
      position: "9m+",
      direction: "OffTarget",
    },
  };
}

function sortedPlayers(events: PlayerEvent[]) {
  return [...getActivePlayers(events)].sort((a, b) => a - b);
}

describe("getActivePlayers", () => {
  test("returns empty for no events or unrelated gameplay events", () => {
    expect(sortedPlayers([])).toEqual([]);
    expect(sortedPlayers([shot(1, 7), shot(2, 12)])).toEqual([]);
  });

  test("derives first-half starters in event-id order from unordered input", () => {
    expect(
      sortedPlayers([starter(30, 12), starter(10, 7), starter(20, 9)]),
    ).toEqual([7, 9, 12]);
  });

  test("applies substitutions and player re-entry", () => {
    expect(
      sortedPlayers([
        substitution(4, 9, 7),
        starter(2, 12),
        substitution(3, 7, 9),
        starter(1, 7),
      ]),
    ).toEqual([7, 12]);
  });

  test("clears first-half players once, keeps all second-half starters, and applies later substitutions", () => {
    expect(
      sortedPlayers([
        substitution(50, 9, 7, "secondHalf"),
        starter(40, 12, "secondHalf"),
        starter(10, 7),
        starter(30, 9, "secondHalf"),
        starter(20, 12),
      ]),
    ).toEqual([7, 12]);
  });

  test("reduces on-court count on suspension, supports overlapping reductions, and restores on end", () => {
    const sevenStarters = [1, 2, 3, 4, 5, 6, 7].map((n) => starter(n, n));
    const s5 = suspension(10, 5, 5);
    const s7 = suspension(11, 7, 7);

    // 7 -> 6 on first suspension
    expect(sortedPlayers([...sevenStarters, s5])).toEqual([1, 2, 3, 4, 6, 7]);
    // 6 -> 5 on overlapping suspension
    expect(sortedPlayers([...sevenStarters, s5, s7])).toEqual([1, 2, 3, 4, 6]);
    // Ending #5 restores #5 (5 -> 6)
    expect(
      sortedPlayers([...sevenStarters, s5, s7, suspensionEnded(12, 10, 5)]),
    ).toEqual([1, 2, 3, 4, 5, 6]);
    // Ending #7 restores #7 (6 -> 7)
    expect(
      sortedPlayers([
        ...sevenStarters,
        s5,
        s7,
        suspensionEnded(12, 10, 5),
        suspensionEnded(13, 11, 7),
      ]),
    ).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // Undoing #5's suspension immediately restores #5
    expect(sortedPlayers(sevenStarters)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  test("does not restore a player disqualified by a 3rd suspension, but restores a non-disqualified server", () => {
    const sevenStarters = [1, 2, 3, 4, 5, 6, 7].map((n) => starter(n, n));

    // Player #5 receives 3 suspensions and serves all 3
    const thirdBySelf = [
      ...sevenStarters,
      suspension(10, 5, 5),
      suspensionEnded(11, 10, 5),
      suspension(12, 5, 5),
      suspensionEnded(13, 12, 5),
      suspension(14, 5, 5),
      suspensionEnded(15, 14, 5),
    ];
    expect(sortedPlayers(thirdBySelf)).toEqual([1, 2, 3, 4, 6, 7]);

    // Bench player #9 receives 3rd suspension, on-court player #6 serves it -> #6 CAN return
    const thirdByBench = [
      ...sevenStarters,
      suspension(10, 9, 6),
      suspensionEnded(11, 10, 9),
      suspension(12, 9, 6),
      suspensionEnded(13, 12, 9),
      suspension(14, 9, 6),
      suspensionEnded(15, 14, 9),
    ];
    expect(sortedPlayers(thirdByBench)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  test("keeps a player off court until all overlapping suspensions they serve have ended", () => {
    const starters = [starter(1, 5), starter(2, 7)];
    const first = suspension(10, 5, 5);
    const second = suspension(11, 5, 5);

    expect(
      sortedPlayers([...starters, first, second, suspensionEnded(12, 10, 5)]),
    ).toEqual([7]);
    expect(
      sortedPlayers([
        ...starters,
        first,
        second,
        suspensionEnded(12, 10, 5),
        suspensionEnded(13, 11, 5),
      ]),
    ).toEqual([5, 7]);
  });

  test("does not restore a player who was subbed out, and restores carried-over suspension in second half", () => {
    // Subbed out after re-entering in 2nd half -> ending suspension does not resurrect them
    const subbedOut = [
      starter(1, 5),
      starter(2, 7),
      suspension(10, 5, 5, "firstHalf"),
      starter(20, 5, "secondHalf"),
      starter(21, 7, "secondHalf"),
      substitution(22, 5, 9, "secondHalf"),
      suspensionEnded(23, 10, 5, "secondHalf"),
    ];
    expect(sortedPlayers(subbedOut)).toEqual([7, 9]);

    // Carried-over suspension from first half with reduced second-half lineup -> restores on end
    const carriedOver = [
      starter(1, 5, "firstHalf"),
      starter(2, 7, "firstHalf"),
      suspension(10, 5, 5, "firstHalf"),
      starter(20, 7, "secondHalf"),
      suspensionEnded(21, 10, 5, "secondHalf"),
    ];
    expect(sortedPlayers(carriedOver)).toEqual([5, 7]);
  });
});
