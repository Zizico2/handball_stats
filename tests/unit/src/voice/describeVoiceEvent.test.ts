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
        player: 7,
        event: {
          outcome: "goal",
          situation: "openPlay",
          zone: "leftWing",
          aim: "TopLeft",
        },
      },
      context,
    ),
  ).toBe("#7 Rui shot, goal, left wing, top left");
});

test("formatShotOutcome classifies each shot outcome with a visual tone", () => {
  expect(formatShotOutcome({ outcome: "goal" })).toEqual({
    label: "Goal",
    tone: "green",
  });
  expect(formatShotOutcome({ outcome: "saved" })).toEqual({
    label: "Saved",
    tone: "yellow",
  });
  expect(formatShotOutcome({ outcome: "missed" })).toEqual({
    label: "Missed",
    tone: "gray",
  });
  expect(formatShotOutcome({ outcome: "post" })).toEqual({
    label: "Post",
    tone: "orange",
  });
  expect(formatShotOutcome({ outcome: "blocked" })).toEqual({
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
