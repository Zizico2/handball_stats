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

function redCard(
  id: number,
  player: number,
  half: "firstHalf" | "secondHalf" = "firstHalf",
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    player,
    game_id: testClientId(100),
    ellapsed_seconds: 45,
    half,
    eventType: "redCard",
    eventGroup: "sanction",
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

  test("removes a red-carded player immediately and prevents re-entry", () => {
    const events = [
      starter(1, 4),
      starter(2, 7),
      redCard(3, 4),
      substitution(4, 7, 4),
      starter(5, 4, "secondHalf"),
      starter(6, 7, "secondHalf"),
    ];
    expect(sortedPlayers(events.slice(0, 3))).toEqual([7]);
    expect(sortedPlayers(events.slice(0, 4))).toEqual([]);
    expect(sortedPlayers(events)).toEqual([7]);
  });

  test("restores a player to court when their red card is undone", () => {
    const events = [starter(1, 4), starter(2, 7), redCard(3, 4)];
    expect(sortedPlayers(events)).toEqual([7]);

    const afterUndo = events.filter((event) => event.id !== testClientId(3));
    expect(sortedPlayers(afterUndo)).toEqual([4, 7]);
  });
});
