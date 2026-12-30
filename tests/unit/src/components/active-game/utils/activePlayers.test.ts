import { describe, expect, test } from "vitest";
import { getActivePlayers } from "@/components/active-game/utils/activePlayers";
import type { ClientId, PlayerEvent } from "@/datamodel";
import { testClientId } from "@/testing/clientId";

const P4 = testClientId(4);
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
});
