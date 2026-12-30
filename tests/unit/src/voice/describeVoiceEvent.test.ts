import { expect, test } from "vitest";
import type { PlayerEventDraft } from "@/datamodel";
import {
  describeVoiceEvent,
  formatShotOutcome,
  resolveVoicePlayer,
} from "@/voice/describeVoiceEvent";

test("review follows the current roster for each participant and the draft for the outcome", () => {
  const context = {
    players: [
      { number: 7, name: "Alex" },
      { number: 12, name: "Bea" },
    ],
  };
  const sub: PlayerEventDraft = {
    eventType: "substitution",
    eventGroup: "substitution",
    player: 7,
    event: { playerIn: 12 },
  };
  expect(describeVoiceEvent(sub, context)).toBe("#12 Bea in for #7 Alex");
  context.players[0].name = "Rui";
  expect(describeVoiceEvent(sub, context)).toBe("#12 Bea in for #7 Rui");
  expect(
    describeVoiceEvent(
      {
        eventType: "twoMinuteSuspension",
        eventGroup: "sanction",
        player: 7,
        event: { servedBy: 12 },
      },
      context,
    ),
  ).toBe("#7 Rui 2 min suspension, served by #12 Bea");
  expect(
    describeVoiceEvent(
      {
        eventType: "shot",
        eventGroup: "attack",
        player: 7,
        event: {
          direction: "OnTarget",
          goal: true,
          position: "leftWing",
          aim: "TopLeft",
        },
      },
      context,
    ),
  ).toBe("#7 Rui shot, goal, left wing, top left");
  expect(
    describeVoiceEvent(
      {
        eventType: "shot",
        eventGroup: "attack",
        player: 7,
        event: {
          direction: "OnTarget",
          goal: false,
          position: "unknown",
          aim: "TopRight",
        },
      },
      context,
    ),
  ).toBe("#7 Rui shot, on target, unknown, top right");
});

test("formatShotOutcome classifies each shot outcome with a visual tone", () => {
  expect(formatShotOutcome({ goal: true, direction: "OnTarget" })).toEqual({
    label: "Goal",
    tone: "green",
  });
  expect(formatShotOutcome({ goal: false, direction: "OnTarget" })).toEqual({
    label: "No goal",
    tone: "yellow",
  });
  expect(formatShotOutcome({ goal: false, direction: "OffTarget" })).toEqual({
    label: "Miss",
    tone: "gray",
  });
  expect(formatShotOutcome({ goal: false, direction: "Post" })).toEqual({
    label: "Post",
    tone: "orange",
  });
  expect(formatShotOutcome({ goal: false, direction: "Blocked" })).toEqual({
    label: "Blocked",
    tone: "gray",
  });
});

test("resolveVoicePlayer separates jersey number from trimmed player name", () => {
  const players = [
    { number: 7, name: " Alex " },
    { number: 9, name: "   " },
  ];
  expect(resolveVoicePlayer(7, players)).toEqual({ number: 7, name: "Alex" });
  expect(resolveVoicePlayer(9, players)).toEqual({ number: 9, name: null });
  expect(resolveVoicePlayer(99, players)).toEqual({ number: 99, name: null });
});
