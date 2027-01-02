import { describe, expect, test } from "vitest";
import { getActivePlayers } from "@/components/active-game/utils/activePlayers";
import type { ClientId, GameLineup, PlayerEvent } from "@/datamodel";
import { testClientId } from "@/testing/clientId";

const GAME_ID = testClientId(100);
const P1 = testClientId(1);
const P2 = testClientId(2);
const P3 = testClientId(3);
const P4 = testClientId(4);
const P5 = testClientId(5);
const P6 = testClientId(6);
const P7 = testClientId(7);
const P9 = testClientId(9);
const P12 = testClientId(12);

function lineup(
  playerIds: ClientId[],
  half: "firstHalf" | "secondHalf" = "firstHalf",
): GameLineup {
  return { gameId: GAME_ID, half, playerIds };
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
    team: "us",
    playerId,
    gameId: GAME_ID,
    elapsedSeconds: 30,
    half,
    eventType: "substitution",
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
    team: "us",
    playerId: offenderId,
    gameId: GAME_ID,
    elapsedSeconds: id * 10,
    half,
    eventType: "twoMinuteSuspension",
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
    team: "us",
    playerId,
    gameId: GAME_ID,
    elapsedSeconds: id * 10,
    half,
    eventType: "twoMinuteSuspensionEnded",
    event: { suspensionId: testClientId(suspensionId) },
  };
}

function shot(id: number, playerId: ClientId): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    team: "us",
    playerId,
    gameId: GAME_ID,
    elapsedSeconds: 15,
    half: "firstHalf",
    eventType: "shot",
    event: {
      outcome: "missed",
      situation: "openPlay",
      zone: "9m",
      aim: null,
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
    team: "us",
    playerId,
    gameId: GAME_ID,
    elapsedSeconds: 45,
    half,
    eventType: "redCard",
  };
}

function sortedPlayers(events: PlayerEvent[], lineups: GameLineup[] = []) {
  return [...getActivePlayers(events, lineups)].sort();
}

describe("getActivePlayers", () => {
  test("returns empty for no lineups or unrelated gameplay events", () => {
    expect(sortedPlayers([])).toEqual([]);
    expect(sortedPlayers([shot(1, P7), shot(2, P12)])).toEqual([]);
  });

  test("derives first-half starters from game lineups", () => {
    expect(sortedPlayers([], [lineup([P12, P7, P9])])).toEqual(
      [P7, P9, P12].sort(),
    );
  });

  test("applies substitutions and player re-entry", () => {
    expect(
      sortedPlayers(
        [substitution(4, P9, P7), substitution(3, P7, P9)],
        [lineup([P7, P12])],
      ),
    ).toEqual([P7, P12].sort());
  });

  test("clears first-half players once, keeps all second-half starters, and applies later substitutions", () => {
    expect(
      sortedPlayers(
        [substitution(50, P9, P7, "secondHalf")],
        [lineup([P7, P12], "firstHalf"), lineup([P9, P12], "secondHalf")],
      ),
    ).toEqual([P7, P12].sort());
  });

  test("removes a red-carded player immediately and prevents re-entry", () => {
    const first = lineup([P4, P7], "firstHalf");
    const second = lineup([P4, P7], "secondHalf");
    expect(sortedPlayers([redCard(3, P4)], [first])).toEqual([P7]);
    expect(
      sortedPlayers([redCard(3, P4), substitution(4, P7, P4)], [first]),
    ).toEqual([]);
    expect(
      sortedPlayers([redCard(3, P4), substitution(4, P7, P4)], [first, second]),
    ).toEqual([P7]);
  });

  test("restores a player to court when their red card is undone", () => {
    const lineups = [lineup([P4, P7])];
    const events = [redCard(3, P4)];
    expect(sortedPlayers(events, lineups)).toEqual([P7]);

    const afterUndo = events.filter((event) => event.id !== testClientId(3));
    expect(sortedPlayers(afterUndo, lineups)).toEqual([P4, P7].sort());
  });

  test("reduces on-court count on suspension, supports overlapping reductions, and restores on end", () => {
    const sevenIds = [P1, P2, P3, P4, P5, P6, P7];
    const lineups = [lineup(sevenIds)];
    const s5 = suspension(10, P5, P5);
    const s7 = suspension(11, P7, P7);

    // 7 -> 6 on first suspension
    expect(sortedPlayers([s5], lineups)).toEqual(
      [P1, P2, P3, P4, P6, P7].sort(),
    );
    // 6 -> 5 on overlapping suspension
    expect(sortedPlayers([s5, s7], lineups)).toEqual(
      [P1, P2, P3, P4, P6].sort(),
    );
    // Ending #5 restores #5 (5 -> 6)
    expect(
      sortedPlayers([s5, s7, suspensionEnded(12, 10, P5)], lineups),
    ).toEqual([P1, P2, P3, P4, P5, P6].sort());
    // Ending #7 restores #7 (6 -> 7)
    expect(
      sortedPlayers(
        [s5, s7, suspensionEnded(12, 10, P5), suspensionEnded(13, 11, P7)],
        lineups,
      ),
    ).toEqual([...sevenIds].sort());
    // Undoing #5's suspension immediately restores #5
    expect(sortedPlayers([], lineups)).toEqual([...sevenIds].sort());
  });

  test("does not restore a player disqualified by a 3rd suspension, but restores a non-disqualified server", () => {
    const sevenIds = [P1, P2, P3, P4, P5, P6, P7];
    const lineups = [lineup(sevenIds)];

    const thirdBySelf = [
      suspension(10, P5, P5),
      suspensionEnded(11, 10, P5),
      suspension(12, P5, P5),
      suspensionEnded(13, 12, P5),
      suspension(14, P5, P5),
      suspensionEnded(15, 14, P5),
    ];
    expect(sortedPlayers(thirdBySelf, lineups)).toEqual(
      [P1, P2, P3, P4, P6, P7].sort(),
    );

    const thirdByBench = [
      suspension(10, P9, P6),
      suspensionEnded(11, 10, P9),
      suspension(12, P9, P6),
      suspensionEnded(13, 12, P9),
      suspension(14, P9, P6),
      suspensionEnded(15, 14, P9),
    ];
    expect(sortedPlayers(thirdByBench, lineups)).toEqual([...sevenIds].sort());
  });

  test("keeps a player off court until all overlapping suspensions they serve have ended", () => {
    const lineups = [lineup([P5, P7])];
    const first = suspension(10, P5, P5);
    const second = suspension(11, P5, P5);

    expect(
      sortedPlayers([first, second, suspensionEnded(12, 10, P5)], lineups),
    ).toEqual([P7]);
    expect(
      sortedPlayers(
        [
          first,
          second,
          suspensionEnded(12, 10, P5),
          suspensionEnded(13, 11, P5),
        ],
        lineups,
      ),
    ).toEqual([P5, P7].sort());
  });

  test("does not restore a player who was subbed out, and restores carried-over suspension in second half", () => {
    const subbedOutLineups = [
      lineup([P5, P7], "firstHalf"),
      lineup([P5, P7], "secondHalf"),
    ];
    const subbedOutEvents = [
      suspension(10, P5, P5, "firstHalf"),
      substitution(22, P5, P9, "secondHalf"),
      suspensionEnded(23, 10, P5, "secondHalf"),
    ];
    expect(sortedPlayers(subbedOutEvents, subbedOutLineups)).toEqual(
      [P7, P9].sort(),
    );

    const carriedOverLineups = [
      lineup([P5, P7], "firstHalf"),
      lineup([P7], "secondHalf"),
    ];
    const carriedOverEvents = [
      suspension(10, P5, P5, "firstHalf"),
      suspensionEnded(21, 10, P5, "secondHalf"),
    ];
    expect(sortedPlayers(carriedOverEvents, carriedOverLineups)).toEqual(
      [P5, P7].sort(),
    );
  });
});
