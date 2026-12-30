import { describe, expect, test } from "vitest";
import { getActivePlayers } from "@/components/active-game/utils/activePlayers";
import {
  formatUndoEventLabel,
  getLastUndoableEvent,
} from "@/components/active-game/utils/lastUndoableEvent";
import type { ClientId, PlayerEvent } from "@/datamodel";
import { countGoals } from "@/lib/display/countGoals";
import { testClientId } from "@/testing/clientId";

const P7 = testClientId(70);
const P9 = testClientId(90);
const P12 = testClientId(120);

const labels: Record<ClientId, string> = {
  [P7]: "#7",
  [P9]: "#9",
  [P12]: "#12",
};
const getPlayerLabel = (playerId: ClientId) => labels[playerId] ?? playerId;

function startingPlayer(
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

function shot(
  id: number,
  playerId: ClientId,
  goal: boolean,
  ellapsed_seconds = 60,
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId,
    game_id: testClientId(100),
    ellapsed_seconds,
    half: "firstHalf",
    eventType: "shot",
    eventGroup: "attack",
    event: {
      goal,
      position: "9m+",
      direction: "OnTarget",
      aim: "TopLeft",
    },
  };
}

function substitution(
  id: number,
  playerOutId: ClientId,
  playerInId: ClientId,
  ellapsed_seconds = 90,
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId: playerOutId,
    game_id: testClientId(100),
    ellapsed_seconds,
    half: "firstHalf",
    eventType: "substitution",
    eventGroup: "substitution",
    event: { playerInId },
  };
}

function yellowCard(id: number, playerId: ClientId): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    playerId,
    game_id: testClientId(100),
    ellapsed_seconds: 120,
    half: "firstHalf",
    eventType: "yellowCard",
    eventGroup: "sanction",
  };
}

describe("getLastUndoableEvent", () => {
  test("returns null when only starting lineup exists", () => {
    expect(
      getLastUndoableEvent([startingPlayer(1, P7), startingPlayer(2, P12)]),
    ).toBeNull();
  });

  test("skips startingPlayer and returns highest id gameplay event", () => {
    const events: PlayerEvent[] = [
      startingPlayer(1, P7),
      startingPlayer(2, P12),
      shot(3, P7, true),
      substitution(5, P7, P9),
      yellowCard(4, P12),
    ];

    const last = getLastUndoableEvent(events);
    expect(last?.sequence).toBe(5);
    expect(last?.eventType).toBe("substitution");
  });
});

describe("formatUndoEventLabel", () => {
  test("formats shots, substitutions, and sanctions", () => {
    expect(formatUndoEventLabel(shot(1, P7, true), getPlayerLabel)).toBe(
      "#7 — Shot (Goal)",
    );
    expect(formatUndoEventLabel(shot(2, P7, false), getPlayerLabel)).toBe(
      "#7 — Shot (Miss)",
    );
    expect(formatUndoEventLabel(substitution(3, P7, P9), getPlayerLabel)).toBe(
      "#7 → #9",
    );
    expect(formatUndoEventLabel(yellowCard(4, P12), getPlayerLabel)).toBe(
      "#12 — Yellow Card",
    );
  });
});

describe("undo derived state", () => {
  test("removing a goal shot updates countGoals", () => {
    const events: PlayerEvent[] = [
      startingPlayer(1, P7),
      shot(2, P7, true),
      shot(3, P12, false),
    ];
    expect(countGoals(events)).toBe(1);

    const last = getLastUndoableEvent(events);
    expect(last?.sequence).toBe(3);
    const afterUndo = events.filter((event) => event.id !== last?.id);
    // Miss was last; goals unchanged until the goal is undone
    expect(countGoals(afterUndo)).toBe(1);

    const afterGoalUndo = afterUndo.filter((event) => event.sequence !== 2);
    expect(countGoals(afterGoalUndo)).toBe(0);
  });

  test("removing a substitution restores on-court players", () => {
    const events: PlayerEvent[] = [
      startingPlayer(1, P7),
      startingPlayer(2, P12),
      substitution(3, P7, P9),
    ];
    expect([...getActivePlayers(events)].sort()).toEqual([P9, P12].sort());

    const last = getLastUndoableEvent(events);
    const afterUndo = events.filter((event) => event.id !== last?.id);
    expect([...getActivePlayers(afterUndo)].sort()).toEqual([P7, P12].sort());
  });
});
