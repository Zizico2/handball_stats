import { describe, expect, test } from "vitest";
import { getActivePlayers } from "@/components/active-game/utils/activePlayers";
import type { ClientId, PlayerEvent } from "@/datamodel";
import { testClientId } from "@/testing/clientId";

const P1 = testClientId(1);
const P2 = testClientId(2);
const P3 = testClientId(3);
const P4 = testClientId(4);
const P5 = testClientId(5);
const P6 = testClientId(6);
const P7 = testClientId(7);
const P9 = testClientId(9);
const P12 = testClientId(12);

function starter(
  id: number,
  playerId: ClientId,
  half: "firstHalf" | "secondHalf" = "firstHalf",
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId,
    game_id: testClientId(100),
    ellapsed_seconds: 0,
    half,
    eventType: "startingPlayer",
    eventGroup: "substitution",
  };
}

function substitution(
  id: number,
  playerId: ClientId,
  playerInId: ClientId,
  half: "firstHalf" | "secondHalf" = "firstHalf",
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId,
    game_id: testClientId(100),
    ellapsed_seconds: 30,
    half,
    eventType: "substitution",
    eventGroup: "substitution",
    event: { playerInId },
  };
}

function suspension(
  id: number,
  offenderId: ClientId,
  servedById = offenderId,
  half: "firstHalf" | "secondHalf" = "firstHalf",
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId: offenderId,
    game_id: testClientId(100),
    ellapsed_seconds: id * 10,
    half,
    eventType: "twoMinuteSuspension",
    eventGroup: "sanction",
    event: { servedById },
  };
}

function suspensionEnded(
  id: number,
  suspensionId: number,
  playerId: ClientId,
  half: "firstHalf" | "secondHalf" = "firstHalf",
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId,
    game_id: testClientId(100),
    ellapsed_seconds: id * 10,
    half,
    eventType: "twoMinuteSuspensionEnded",
    eventGroup: "sanction",
    event: { suspensionId: testClientId(suspensionId) },
  };
}

function shot(id: number, playerId: ClientId): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId,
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

function redCard(
  id: number,
  playerId: ClientId,
  half: "firstHalf" | "secondHalf" = "firstHalf",
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId,
    game_id: testClientId(100),
    ellapsed_seconds: 45,
    half,
    eventType: "redCard",
    eventGroup: "sanction",
  };
}

function sortedPlayers(events: PlayerEvent[]) {
  return [...getActivePlayers(events)].sort();
}

describe("getActivePlayers", () => {
  test("returns empty for no events or unrelated gameplay events", () => {
    expect(sortedPlayers([])).toEqual([]);
    expect(sortedPlayers([shot(1, P7), shot(2, P12)])).toEqual([]);
  });

  test("derives first-half starters in event-id order from unordered input", () => {
    expect(
      sortedPlayers([starter(30, P12), starter(10, P7), starter(20, P9)]),
    ).toEqual([P7, P9, P12].sort());
  });

  test("applies substitutions and player re-entry", () => {
    expect(
      sortedPlayers([
        substitution(4, P9, P7),
        starter(2, P12),
        substitution(3, P7, P9),
        starter(1, P7),
      ]),
    ).toEqual([P7, P12].sort());
  });

  test("clears first-half players once, keeps all second-half starters, and applies later substitutions", () => {
    expect(
      sortedPlayers([
        substitution(50, P9, P7, "secondHalf"),
        starter(40, P12, "secondHalf"),
        starter(10, P7),
        starter(30, P9, "secondHalf"),
        starter(20, P12),
      ]),
    ).toEqual([P7, P12].sort());
  });

  test("removes a red-carded player immediately and prevents re-entry", () => {
    const events = [
      starter(1, P4),
      starter(2, P7),
      redCard(3, P4),
      substitution(4, P7, P4),
      starter(5, P4, "secondHalf"),
      starter(6, P7, "secondHalf"),
    ];
    expect(sortedPlayers(events.slice(0, 3))).toEqual([P7]);
    expect(sortedPlayers(events.slice(0, 4))).toEqual([]);
    expect(sortedPlayers(events)).toEqual([P7]);
  });

  test("restores a player to court when their red card is undone", () => {
    const events = [starter(1, P4), starter(2, P7), redCard(3, P4)];
    expect(sortedPlayers(events)).toEqual([P7]);

    const afterUndo = events.filter((event) => event.id !== testClientId(3));
    expect(sortedPlayers(afterUndo)).toEqual([P4, P7].sort());
  });

  test("reduces on-court count on suspension, supports overlapping reductions, and restores on end", () => {
    const sevenIds = [P1, P2, P3, P4, P5, P6, P7];
    const sevenStarters = sevenIds.map((playerId, idx) =>
      starter(idx + 1, playerId),
    );
    const s5 = suspension(10, P5, P5);
    const s7 = suspension(11, P7, P7);

    // 7 -> 6 on first suspension
    expect(sortedPlayers([...sevenStarters, s5])).toEqual(
      [P1, P2, P3, P4, P6, P7].sort(),
    );
    // 6 -> 5 on overlapping suspension
    expect(sortedPlayers([...sevenStarters, s5, s7])).toEqual(
      [P1, P2, P3, P4, P6].sort(),
    );
    // Ending #5 restores #5 (5 -> 6)
    expect(
      sortedPlayers([...sevenStarters, s5, s7, suspensionEnded(12, 10, P5)]),
    ).toEqual([P1, P2, P3, P4, P5, P6].sort());
    // Ending #7 restores #7 (6 -> 7)
    expect(
      sortedPlayers([
        ...sevenStarters,
        s5,
        s7,
        suspensionEnded(12, 10, P5),
        suspensionEnded(13, 11, P7),
      ]),
    ).toEqual([...sevenIds].sort());
    // Undoing #5's suspension immediately restores #5
    expect(sortedPlayers(sevenStarters)).toEqual([...sevenIds].sort());
  });

  test("does not restore a player disqualified by a 3rd suspension, but restores a non-disqualified server", () => {
    const sevenIds = [P1, P2, P3, P4, P5, P6, P7];
    const sevenStarters = sevenIds.map((playerId, idx) =>
      starter(idx + 1, playerId),
    );

    // Player #5 receives 3 suspensions and serves all 3
    const thirdBySelf = [
      ...sevenStarters,
      suspension(10, P5, P5),
      suspensionEnded(11, 10, P5),
      suspension(12, P5, P5),
      suspensionEnded(13, 12, P5),
      suspension(14, P5, P5),
      suspensionEnded(15, 14, P5),
    ];
    expect(sortedPlayers(thirdBySelf)).toEqual([P1, P2, P3, P4, P6, P7].sort());

    // Bench player #9 receives 3rd suspension, on-court player #6 serves it -> #6 CAN return
    const thirdByBench = [
      ...sevenStarters,
      suspension(10, P9, P6),
      suspensionEnded(11, 10, P9),
      suspension(12, P9, P6),
      suspensionEnded(13, 12, P9),
      suspension(14, P9, P6),
      suspensionEnded(15, 14, P9),
    ];
    expect(sortedPlayers(thirdByBench)).toEqual([...sevenIds].sort());
  });

  test("keeps a player off court until all overlapping suspensions they serve have ended", () => {
    const starters = [starter(1, P5), starter(2, P7)];
    const first = suspension(10, P5, P5);
    const second = suspension(11, P5, P5);

    expect(
      sortedPlayers([...starters, first, second, suspensionEnded(12, 10, P5)]),
    ).toEqual([P7]);
    expect(
      sortedPlayers([
        ...starters,
        first,
        second,
        suspensionEnded(12, 10, P5),
        suspensionEnded(13, 11, P5),
      ]),
    ).toEqual([P5, P7].sort());
  });

  test("does not restore a player who was subbed out, and restores carried-over suspension in second half", () => {
    // Subbed out after re-entering in 2nd half -> ending suspension does not resurrect them
    const subbedOut = [
      starter(1, P5),
      starter(2, P7),
      suspension(10, P5, P5, "firstHalf"),
      starter(20, P5, "secondHalf"),
      starter(21, P7, "secondHalf"),
      substitution(22, P5, P9, "secondHalf"),
      suspensionEnded(23, 10, P5, "secondHalf"),
    ];
    expect(sortedPlayers(subbedOut)).toEqual([P7, P9].sort());

    // Carried-over suspension from first half with reduced second-half lineup -> restores on end
    const carriedOver = [
      starter(1, P5, "firstHalf"),
      starter(2, P7, "firstHalf"),
      suspension(10, P5, P5, "firstHalf"),
      starter(20, P7, "secondHalf"),
      suspensionEnded(21, 10, P5, "secondHalf"),
    ];
    expect(sortedPlayers(carriedOver)).toEqual([P5, P7].sort());
  });
});
