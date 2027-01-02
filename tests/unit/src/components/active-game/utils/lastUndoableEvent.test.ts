import { describe, expect, test } from "vitest";
import { getActivePlayers } from "@/components/active-game/utils/activePlayers";
import {
  formatUndoEventLabel,
  getLastUndoableEvent,
} from "@/components/active-game/utils/lastUndoableEvent";
import type { ClientId, GameEvent, GameLineup, PlayerEvent } from "@/datamodel";
import { countGoals } from "@/lib/display/countGoals";
import { testClientId } from "@/testing/clientId";

const GAME_ID = testClientId(100);
const P7 = testClientId(70);
const P9 = testClientId(90);
const P12 = testClientId(120);

const labels: Record<ClientId, string> = {
  [P7]: "#7",
  [P9]: "#9",
  [P12]: "#12",
};
const getPlayerLabel = (playerId: ClientId) => labels[playerId] ?? playerId;

function shot(
  id: number,
  playerId: ClientId,
  outcome: "goal" | "saved" | "missed",
  elapsedSeconds = 60,
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    team: "us",
    playerId,
    gameId: GAME_ID,
    elapsedSeconds,
    half: "firstHalf",
    eventType: "shot",
    event: {
      outcome,
      situation: "openPlay",
      zone: "9m",
      aim: outcome === "missed" ? null : "TopLeft",
    },
  };
}

function substitution(
  id: number,
  playerOutId: ClientId,
  playerInId: ClientId,
  elapsedSeconds = 90,
): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    team: "us",
    playerId: playerOutId,
    gameId: GAME_ID,
    elapsedSeconds,
    half: "firstHalf",
    eventType: "substitution",
    event: { playerInId },
  };
}

function yellowCard(id: number, playerId: ClientId): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    team: "us",
    playerId,
    gameId: GAME_ID,
    elapsedSeconds: 120,
    half: "firstHalf",
    eventType: "yellowCard",
  };
}

function opponentGoal(id: number): GameEvent {
  return {
    id: testClientId(id),
    sequence: id,
    gameId: GAME_ID,
    elapsedSeconds: 125,
    half: "firstHalf",
    eventType: "opponentGoal",
    team: "opponent",
    scoreDelta: 1,
  };
}

describe("getLastUndoableEvent", () => {
  test("returns null when only score events exist", () => {
    expect(getLastUndoableEvent([opponentGoal(1)])).toBeNull();
  });

  test("skips score events and returns highest sequence player event", () => {
    const events: GameEvent[] = [
      shot(3, P7, "goal"),
      substitution(5, P7, P9),
      yellowCard(4, P12),
      opponentGoal(6),
    ];

    const last = getLastUndoableEvent(events);
    expect(last?.sequence).toBe(5);
    expect(last?.eventType).toBe("substitution");
  });
});

describe("formatUndoEventLabel", () => {
  test("formats shots, substitutions, and sanctions", () => {
    expect(formatUndoEventLabel(shot(1, P7, "goal"), getPlayerLabel)).toBe(
      "#7 — Shot (Goal)",
    );
    expect(formatUndoEventLabel(shot(2, P7, "saved"), getPlayerLabel)).toBe(
      "#7 — Shot (Saved)",
    );
    expect(formatUndoEventLabel(shot(5, P7, "missed"), getPlayerLabel)).toBe(
      "#7 — Shot (Missed)",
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
    const events: PlayerEvent[] = [shot(2, P7, "goal"), shot(3, P12, "saved")];
    expect(countGoals(events)).toBe(1);

    const last = getLastUndoableEvent(events);
    expect(last?.sequence).toBe(3);
    const afterUndo = events.filter((event) => event.id !== last?.id);
    expect(countGoals(afterUndo)).toBe(1);

    const afterGoalUndo = afterUndo.filter((event) => event.sequence !== 2);
    expect(countGoals(afterGoalUndo)).toBe(0);
  });

  test("removing a substitution restores on-court players", () => {
    const lineups: GameLineup[] = [
      { gameId: GAME_ID, half: "firstHalf", playerIds: [P7, P12] },
    ];
    const events: PlayerEvent[] = [substitution(3, P7, P9)];
    expect([...getActivePlayers(events, lineups)].sort()).toEqual(
      [P9, P12].sort(),
    );

    const last = getLastUndoableEvent(events);
    const afterUndo = events.filter((event) => event.id !== last?.id);
    expect([...getActivePlayers(afterUndo, lineups)].sort()).toEqual(
      [P7, P12].sort(),
    );
  });
});
