import { describe, expect, test } from "vitest";
import type { PlayerEvent, PlayerEventDraft } from "@/datamodel";
import {
  formatDisqualifiedPlayerMessage,
  getDisqualifiedParticipant,
  getDisqualifiedPlayers,
} from "@/lib/disqualifiedPlayers";
import { testClientId } from "@/testing/clientId";

function redCard(id: number, player: number): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    player,
    game_id: testClientId(100),
    ellapsed_seconds: 60,
    half: "firstHalf",
    eventType: "redCard",
    eventGroup: "sanction",
  };
}

function yellowCard(id: number, player: number): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    player,
    game_id: testClientId(100),
    ellapsed_seconds: 30,
    half: "firstHalf",
    eventType: "yellowCard",
    eventGroup: "sanction",
  };
}

describe("getDisqualifiedPlayers", () => {
  test("returns an empty set when there are no red cards", () => {
    expect(getDisqualifiedPlayers([])).toEqual(new Set());
    expect(getDisqualifiedPlayers([yellowCard(1, 4)])).toEqual(new Set());
  });

  test("derives disqualified players from redCard events and restores eligibility when undone", () => {
    const events = [yellowCard(1, 7), redCard(2, 4), redCard(3, 12)];
    expect(getDisqualifiedPlayers(events)).toEqual(new Set([4, 12]));

    const afterUndo = events.filter((event) => event.id !== testClientId(2));
    expect(getDisqualifiedPlayers(afterUndo)).toEqual(new Set([12]));
  });
});

describe("getDisqualifiedParticipant", () => {
  const disqualified = new Set([4]);

  test("flags player, substitution playerIn, and suspension servedBy", () => {
    const goalDraft: PlayerEventDraft = {
      player: 4,
      eventType: "shot",
      eventGroup: "attack",
      event: { goal: true, direction: "OnTarget", position: "9m+" },
    };
    const subOutDraft: PlayerEventDraft = {
      player: 4,
      eventType: "substitution",
      eventGroup: "substitution",
      event: { playerIn: 9 },
    };
    const subInDraft: PlayerEventDraft = {
      player: 9,
      eventType: "substitution",
      eventGroup: "substitution",
      event: { playerIn: 4 },
    };
    const suspensionOffenderDraft: PlayerEventDraft = {
      player: 4,
      eventType: "twoMinuteSuspension",
      eventGroup: "sanction",
      event: { servedBy: 7 },
    };
    const suspensionServerDraft: PlayerEventDraft = {
      player: 7,
      eventType: "twoMinuteSuspension",
      eventGroup: "sanction",
      event: { servedBy: 4 },
    };
    const repeatRedCardDraft: PlayerEventDraft = {
      player: 4,
      eventType: "redCard",
      eventGroup: "sanction",
    };

    for (const draft of [
      goalDraft,
      subOutDraft,
      subInDraft,
      suspensionOffenderDraft,
      suspensionServerDraft,
      repeatRedCardDraft,
    ]) {
      expect(getDisqualifiedParticipant(draft, disqualified)).toBe(4);
    }
  });

  test("allows events for eligible players and twoMinuteSuspensionEnded for disqualified offenders", () => {
    const eligibleGoal: PlayerEventDraft = {
      player: 7,
      eventType: "shot",
      eventGroup: "attack",
      event: { goal: true, direction: "OnTarget", position: "6m+" },
    };
    const endSuspension: PlayerEventDraft = {
      player: 4,
      eventType: "twoMinuteSuspensionEnded",
      eventGroup: "sanction",
      event: { suspensionId: testClientId(50) },
    };

    expect(getDisqualifiedParticipant(eligibleGoal, disqualified)).toBeNull();
    expect(getDisqualifiedParticipant(endSuspension, disqualified)).toBeNull();
  });

  test("formats a clear disqualification message", () => {
    expect(formatDisqualifiedPlayerMessage(4)).toBe(
      "Player #4 is disqualified with a red card",
    );
  });
});
