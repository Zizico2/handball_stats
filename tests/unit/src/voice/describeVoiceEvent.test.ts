import { expect, test } from "vitest";
import type { PlayerEventDraft } from "@/datamodel";
import { describeVoiceEvent } from "@/voice/describeVoiceEvent";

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
});
