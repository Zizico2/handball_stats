import { describe, expect, test } from "vitest";
import type { ClientId, PlayerEvent, PlayerEventDraft } from "@/datamodel";
import {
  formatDisqualifiedPlayerMessage,
  getDisqualifiedDraftParticipant,
  getDisqualifiedParticipantId,
  getDisqualifiedPlayerIds,
} from "@/lib/disqualifiedPlayers";
import { testClientId } from "@/testing/clientId";

const P4 = testClientId(4);
const P7 = testClientId(7);
const P9 = testClientId(9);
const P12 = testClientId(12);

function redCard(id: number, playerId: ClientId): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    team: "us",
    playerId,
    gameId: testClientId(100),
    elapsedSeconds: 60,
    half: "firstHalf",
    eventType: "redCard",
  };
}

function yellowCard(id: number, playerId: ClientId): PlayerEvent {
  return {
    id: testClientId(id),
    sequence: id,
    team: "us",
    playerId,
    gameId: testClientId(100),
    elapsedSeconds: 30,
    half: "firstHalf",
    eventType: "yellowCard",
  };
}

describe("getDisqualifiedPlayerIds", () => {
  test("returns an empty set when there are no red cards", () => {
    expect(getDisqualifiedPlayerIds([])).toEqual(new Set());
    expect(getDisqualifiedPlayerIds([yellowCard(1, P4)])).toEqual(new Set());
  });

  test("derives disqualified players from redCard events and restores eligibility when undone", () => {
    const events = [yellowCard(1, P7), redCard(2, P4), redCard(3, P12)];
    expect(getDisqualifiedPlayerIds(events)).toEqual(new Set([P4, P12]));

    const afterUndo = events.filter((event) => event.id !== testClientId(2));
    expect(getDisqualifiedPlayerIds(afterUndo)).toEqual(new Set([P12]));
  });
});

describe("getDisqualifiedParticipantId", () => {
  const disqualified = new Set<ClientId>([P4]);
  const meta = {
    id: testClientId(50),
    sequence: 50,
    team: "us" as const,
    gameId: testClientId(100),
    elapsedSeconds: 90,
    half: "firstHalf" as const,
  };

  test("flags playerId, substitution playerInId, and suspension servedById", () => {
    const events: PlayerEvent[] = [
      {
        ...meta,
        playerId: P4,
        eventType: "shot",
        event: {
          outcome: "goal",
          situation: "openPlay",
          zone: "9m",
          aim: null,
        },
      },
      {
        ...meta,
        playerId: P4,
        eventType: "substitution",
        event: { playerInId: P9 },
      },
      {
        ...meta,
        playerId: P9,
        eventType: "substitution",
        event: { playerInId: P4 },
      },
      {
        ...meta,
        playerId: P4,
        eventType: "twoMinuteSuspension",
        event: { servedById: P7 },
      },
      {
        ...meta,
        playerId: P7,
        eventType: "twoMinuteSuspension",
        event: { servedById: P4 },
      },
      {
        ...meta,
        playerId: P4,
        eventType: "redCard",
      },
    ];

    for (const event of events) {
      expect(getDisqualifiedParticipantId(event, disqualified)).toBe(P4);
    }
  });

  test("allows events for eligible players and twoMinuteSuspensionEnded for disqualified offenders", () => {
    const eligibleGoal: PlayerEvent = {
      ...meta,
      playerId: P7,
      eventType: "shot",
      event: { outcome: "goal", situation: "openPlay", zone: "6m", aim: null },
    };
    const endSuspension: PlayerEvent = {
      ...meta,
      playerId: P4,
      eventType: "twoMinuteSuspensionEnded",
      event: { suspensionId: testClientId(50) },
    };

    expect(getDisqualifiedParticipantId(eligibleGoal, disqualified)).toBeNull();
    expect(
      getDisqualifiedParticipantId(endSuspension, disqualified),
    ).toBeNull();
  });
});

describe("getDisqualifiedDraftParticipant", () => {
  const disqualified = new Set([4]);

  test("flags player, substitution playerIn, and suspension servedBy", () => {
    const drafts: PlayerEventDraft[] = [
      {
        player: 4,
        eventType: "shot",
        event: {
          outcome: "goal",
          situation: "openPlay",
          zone: "9m",
          aim: null,
        },
      },
      {
        player: 4,
        eventType: "substitution",
        event: { playerIn: 9 },
      },
      {
        player: 9,
        eventType: "substitution",
        event: { playerIn: 4 },
      },
      {
        player: 4,
        eventType: "twoMinuteSuspension",
        event: { servedBy: 7 },
      },
      {
        player: 7,
        eventType: "twoMinuteSuspension",
        event: { servedBy: 4 },
      },
      {
        player: 4,
        eventType: "redCard",
      },
    ];

    for (const draft of drafts) {
      expect(getDisqualifiedDraftParticipant(draft, disqualified)).toBe(4);
    }
  });

  test("allows eligible drafts and twoMinuteSuspensionEnded", () => {
    const eligibleGoal: PlayerEventDraft = {
      player: 7,
      eventType: "shot",
      event: { outcome: "goal", situation: "openPlay", zone: "6m", aim: null },
    };
    const endSuspension: PlayerEventDraft = {
      player: 4,
      eventType: "twoMinuteSuspensionEnded",
      event: { suspensionId: testClientId(50) },
    };

    expect(
      getDisqualifiedDraftParticipant(eligibleGoal, disqualified),
    ).toBeNull();
    expect(
      getDisqualifiedDraftParticipant(endSuspension, disqualified),
    ).toBeNull();
  });

  test("formats disqualification message", () => {
    expect(formatDisqualifiedPlayerMessage(4)).toBe(
      "Player #4 is disqualified with a red card",
    );
  });
});
