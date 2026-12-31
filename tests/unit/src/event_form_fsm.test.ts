import { describe, expect, test } from "vitest";
import { createActor, fromPromise } from "xstate";
import type { PlayerEvent } from "@/datamodel";
import { canGoBackInEventFlow, eventMachine } from "@/event_form_fsm";
import { testClientId } from "@/testing/clientId";
import type { DeepPartial } from "@/utils";

const GAME_ID = testClientId(10);
const EVENT_ID = testClientId(50);
const PLAYER_7 = testClientId(7);
const PLAYER_12 = testClientId(12);
const PLAYER_9 = testClientId(9);

function startTestActor() {
  const persisted: DeepPartial<PlayerEvent>[] = [];
  const actor = createActor(
    eventMachine.provide({
      actors: {
        persistEvent: fromPromise(
          async ({ input }: { input: DeepPartial<PlayerEvent> }) => {
            persisted.push(input);
          },
        ),
      },
    }),
  );
  actor.start();
  return { actor, persisted };
}

describe("eventMachine quick flows and BACK transitions", () => {
  test("START_QUICK_GOAL commits a goal in 2 taps with null position and preserved timestamp", async () => {
    const { actor, persisted } = startTestActor();
    actor.send({
      type: "START_QUICK_GOAL",
      game_id: GAME_ID,
      id: EVENT_ID,
      half: "firstHalf",
      ellapsed_seconds: 123,
    });

    expect(actor.getSnapshot().value).toBe("pickingPlayer");
    expect(canGoBackInEventFlow(actor.getSnapshot())).toBe(false);

    actor.send({ type: "PICK_PLAYER", playerId: PLAYER_7 });
    await Promise.resolve();

    expect(persisted).toHaveLength(1);
    expect(persisted[0]).toMatchObject({
      id: EVENT_ID,
      game_id: GAME_ID,
      half: "firstHalf",
      ellapsed_seconds: 123,
      playerId: PLAYER_7,
      eventType: "shot",
      eventGroup: "attack",
      event: {
        goal: true,
        direction: "OnTarget",
        position: null,
      },
    });
  });

  test("BACK steps backward through shot flow while preserving id and first-tap timestamp", async () => {
    const { actor, persisted } = startTestActor();
    actor.send({
      type: "START",
      eventGroup: "attack",
      game_id: GAME_ID,
      id: EVENT_ID,
      half: "secondHalf",
      ellapsed_seconds: 412,
    });
    expect(canGoBackInEventFlow(actor.getSnapshot())).toBe(false);

    actor.send({ type: "PICK_ATTACK_EVENT_TYPE", eventType: "shot" });
    expect(actor.getSnapshot().value).toBe("pickingPlayer");
    expect(canGoBackInEventFlow(actor.getSnapshot())).toBe(true);

    actor.send({ type: "PICK_PLAYER", playerId: PLAYER_7 });
    expect(actor.getSnapshot().value).toBe("pickingShotPosition");

    actor.send({ type: "PICK_SHOT_POSITION", position: "leftWing" });
    expect(actor.getSnapshot().value).toBe("pickingShotDirection");

    actor.send({
      type: "PICK_SHOT_DIRECTION",
      pick: { direction: "OnTarget", aim: "TopLeft" },
    });
    expect(actor.getSnapshot().value).toBe("pickingGoalOrNoGoal");

    // Step all the way back to startingAttack
    actor.send({ type: "BACK" });
    expect(actor.getSnapshot().value).toBe("pickingShotDirection");
    expect(actor.getSnapshot().context.playerEvent.ellapsed_seconds).toBe(412);

    actor.send({ type: "BACK" });
    expect(actor.getSnapshot().value).toBe("pickingShotPosition");
    expect(actor.getSnapshot().context.playerEvent.ellapsed_seconds).toBe(412);

    actor.send({ type: "BACK" });
    expect(actor.getSnapshot().value).toBe("pickingPlayer");
    expect(actor.getSnapshot().context.playerEvent.playerId).toBeUndefined();

    actor.send({ type: "BACK" });
    expect(actor.getSnapshot().value).toBe("startingAttack");
    expect(actor.getSnapshot().context.playerEvent.id).toBe(EVENT_ID);
    expect(actor.getSnapshot().context.playerEvent.ellapsed_seconds).toBe(412);
    expect(actor.getSnapshot().context.playerEvent.half).toBe("secondHalf");

    // Re-pick shot, skip position, pick Blocked → commits immediately with original timestamp
    actor.send({ type: "PICK_ATTACK_EVENT_TYPE", eventType: "shot" });
    actor.send({ type: "PICK_PLAYER", playerId: PLAYER_12 });
    actor.send({ type: "PICK_SHOT_POSITION", position: null });
    actor.send({
      type: "PICK_SHOT_DIRECTION",
      pick: { direction: "Blocked" },
    });
    await Promise.resolve();

    expect(persisted).toHaveLength(1);
    expect(persisted[0]).toMatchObject({
      id: EVENT_ID,
      ellapsed_seconds: 412,
      half: "secondHalf",
      playerId: PLAYER_12,
      eventType: "shot",
      event: {
        goal: false,
        direction: "Blocked",
        position: null,
      },
    });
  });

  test("START_WITH_PLAYER supports sub out and preselected attack/defense shortcuts", async () => {
    const { actor, persisted } = startTestActor();
    actor.send({
      type: "START_WITH_PLAYER",
      eventGroup: "substitution",
      eventType: "substitution",
      playerId: PLAYER_7,
      game_id: GAME_ID,
      id: EVENT_ID,
      half: "firstHalf",
      ellapsed_seconds: 88,
    });
    expect(actor.getSnapshot().value).toBe("pickingSubstitutionPlayerIn");
    expect(canGoBackInEventFlow(actor.getSnapshot())).toBe(false);

    actor.send({ type: "PICK_PLAYER", playerId: PLAYER_9 });
    await Promise.resolve();

    expect(persisted[0]).toMatchObject({
      id: EVENT_ID,
      ellapsed_seconds: 88,
      playerId: PLAYER_7,
      eventType: "substitution",
      event: { playerInId: PLAYER_9 },
    });
  });

  test("manual substitution allows BACK from entering player to leaving player", () => {
    const { actor } = startTestActor();
    actor.send({
      type: "START",
      eventGroup: "substitution",
      game_id: GAME_ID,
      id: EVENT_ID,
      half: "firstHalf",
      ellapsed_seconds: 77,
    });
    expect(actor.getSnapshot().value).toBe("pickingPlayer");
    expect(canGoBackInEventFlow(actor.getSnapshot())).toBe(false);

    actor.send({ type: "PICK_PLAYER", playerId: PLAYER_7 });
    expect(actor.getSnapshot().value).toBe("pickingSubstitutionPlayerIn");
    expect(canGoBackInEventFlow(actor.getSnapshot())).toBe(true);

    actor.send({ type: "BACK" });
    expect(actor.getSnapshot().value).toBe("pickingPlayer");
    expect(actor.getSnapshot().context.playerEvent.ellapsed_seconds).toBe(77);
  });
});
