import { describe, expect, test } from "vitest";
import { createActor, fromPromise, waitFor } from "xstate";
import type { PlayerEvent } from "@/datamodel";
import { eventMachine } from "@/event_form_fsm";
import { testClientId } from "@/testing/clientId";
import type { DeepPartial } from "@/utils";

const P7 = testClientId(70);
const P12 = testClientId(120);
const P99 = testClientId(990);

const START = {
  type: "START" as const,
  eventGroup: "attack" as const,
  ellapsed_seconds: 42,
  game_id: testClientId(5),
  id: testClientId(9),
  half: "firstHalf" as const,
};

function createTestActor(
  persist: (event: DeepPartial<PlayerEvent>) => Promise<void> = async () => {},
) {
  return createActor(
    eventMachine.provide({
      actors: {
        persistEvent: fromPromise(
          async ({ input }: { input: DeepPartial<PlayerEvent> }) => {
            await persist(input);
          },
        ),
      },
    }),
  );
}

async function waitForPersistedIdle(
  actor: ReturnType<typeof createTestActor>,
  persisted: DeepPartial<PlayerEvent>[],
  count = 1,
) {
  await waitFor(
    actor,
    (snapshot) => snapshot.matches("idle") && persisted.length === count,
  );
}

describe("event form state machine", () => {
  test("persists on-target goals and completes off-target shots as misses", async () => {
    const persisted: DeepPartial<PlayerEvent>[] = [];
    const actor = createTestActor(async (event) => {
      persisted.push(event);
    });
    actor.start();

    actor.send(START);
    actor.send({ type: "PICK_ATTACK_EVENT_TYPE", eventType: "shot" });
    actor.send({ type: "PICK_PLAYER", playerId: P7 });
    actor.send({ type: "PICK_SHOT_POSITION", position: "9m+" });
    actor.send({
      type: "PICK_SHOT_DIRECTION",
      pick: { direction: "OnTarget", aim: "TopLeft" },
    });
    actor.send({ type: "PICK_GOAL_OR_NO_GOAL", goal: true });
    await waitForPersistedIdle(actor, persisted);

    expect(persisted[0]).toEqual({
      eventGroup: "attack",
      ellapsed_seconds: 42,
      game_id: testClientId(5),
      id: testClientId(9),
      half: "firstHalf",
      eventType: "shot",
      playerId: P7,
      event: {
        position: "9m+",
        direction: "OnTarget",
        aim: "TopLeft",
        goal: true,
      },
    });

    actor.send({ ...START, id: testClientId(10), ellapsed_seconds: 51 });
    actor.send({ type: "PICK_ATTACK_EVENT_TYPE", eventType: "shot" });
    actor.send({ type: "PICK_PLAYER", playerId: P12 });
    actor.send({ type: "PICK_SHOT_POSITION", position: "leftWing" });
    actor.send({
      type: "PICK_SHOT_DIRECTION",
      pick: { direction: "OffTarget" },
    });
    await waitForPersistedIdle(actor, persisted, 2);

    expect(persisted[1]).toMatchObject({
      id: testClientId(10),
      eventType: "shot",
      playerId: P12,
      event: {
        position: "leftWing",
        direction: "OffTarget",
        goal: false,
      },
    });
    actor.stop();
  });

  test("persists representative non-shot groups and substitutions", async () => {
    const scenarios = [
      {
        group: "attack",
        pick: { type: "PICK_ATTACK_EVENT_TYPE", eventType: "lostBall" },
      },
      {
        group: "defense",
        pick: { type: "PICK_DEFENSE_EVENT_TYPE", eventType: "interception" },
      },
      {
        group: "sanction",
        pick: { type: "PICK_SANCTION_EVENT_TYPE", eventType: "yellowCard" },
      },
    ] as const;

    for (const [index, scenario] of scenarios.entries()) {
      const persisted: DeepPartial<PlayerEvent>[] = [];
      const actor = createTestActor(async (event) => {
        persisted.push(event);
      });
      actor.start();
      actor.send({
        ...START,
        id: testClientId(20 + index),
        eventGroup: scenario.group,
      });
      actor.send(scenario.pick);
      actor.send({ type: "PICK_PLAYER", playerId: P7 });
      await waitForPersistedIdle(actor, persisted);
      expect(persisted[0]).toMatchObject({
        eventGroup: scenario.group,
        eventType: scenario.pick.eventType,
        playerId: P7,
      });
      actor.stop();
    }

    const persisted: DeepPartial<PlayerEvent>[] = [];
    const substitution = createTestActor(async (event) => {
      persisted.push(event);
    });
    substitution.start();
    substitution.send({
      ...START,
      id: testClientId(30),
      eventGroup: "substitution",
    });
    substitution.send({ type: "PICK_PLAYER", playerId: P7 });
    substitution.send({ type: "PICK_PLAYER", playerId: P12 });
    await waitForPersistedIdle(substitution, persisted);
    expect(persisted[0]).toMatchObject({
      eventGroup: "substitution",
      eventType: "substitution",
      playerId: P7,
      event: { playerInId: P12 },
    });
    substitution.stop();
  });

  test("cancel resets partial context and allows a clean restart", async () => {
    const persisted: DeepPartial<PlayerEvent>[] = [];
    const actor = createTestActor(async (event) => {
      persisted.push(event);
    });
    actor.start();

    actor.send(START);
    actor.send({ type: "PICK_ATTACK_EVENT_TYPE", eventType: "shot" });
    actor.send({ type: "PICK_PLAYER", playerId: P7 });
    expect(actor.getSnapshot().context.playerEvent).toMatchObject({
      eventType: "shot",
      playerId: P7,
    });

    actor.send({ type: "CANCEL" });
    expect(actor.getSnapshot().matches("idle")).toBe(true);
    expect(actor.getSnapshot().context.playerEvent).toEqual({});

    actor.send({
      ...START,
      eventGroup: "defense",
      id: testClientId(40),
      ellapsed_seconds: 3,
      half: "secondHalf",
    });
    actor.send({
      type: "PICK_DEFENSE_EVENT_TYPE",
      eventType: "blockedShot",
    });
    actor.send({ type: "PICK_PLAYER", playerId: P12 });
    await waitForPersistedIdle(actor, persisted);
    expect(persisted[0]).toEqual({
      eventGroup: "defense",
      ellapsed_seconds: 3,
      game_id: testClientId(5),
      id: testClientId(40),
      half: "secondHalf",
      eventType: "blockedShot",
      playerId: P12,
    });
    expect(actor.getSnapshot().context.playerEvent).toEqual({});
    actor.stop();
  });

  test("ignores messages that are invalid for the current state", () => {
    const actor = createTestActor();
    actor.start();

    actor.send({ type: "PICK_PLAYER", playerId: P99 });
    expect(actor.getSnapshot().matches("idle")).toBe(true);
    expect(actor.getSnapshot().context.playerEvent).toEqual({});

    actor.send(START);
    expect(actor.getSnapshot().matches("startingAttack")).toBe(true);
    const before = actor.getSnapshot().context.playerEvent;
    actor.send({
      type: "PICK_DEFENSE_EVENT_TYPE",
      eventType: "interception",
    });
    actor.send({
      type: "PICK_ATTACK_EVENT_TYPE",
      eventType: "interception",
    });
    expect(actor.getSnapshot().matches("startingAttack")).toBe(true);
    expect(actor.getSnapshot().context.playerEvent).toEqual(before);
    actor.stop();
  });

  test("retries the same event after persistence rejects", async () => {
    const attempts: DeepPartial<PlayerEvent>[] = [];
    const actor = createTestActor(async (event) => {
      attempts.push(event);
      if (attempts.length === 1) {
        throw new Error("temporary persistence failure");
      }
    });
    actor.start();

    actor.send({ ...START, eventGroup: "sanction" });
    actor.send({
      type: "PICK_SANCTION_EVENT_TYPE",
      eventType: "twoMinuteSuspension",
    });
    actor.send({ type: "PICK_PLAYER", playerId: P7 });
    actor.send({ type: "PICK_SUSPENSION_SERVER", playerId: P7 });
    await waitFor(actor, (snapshot) => snapshot.matches("persistFailed"));
    expect(attempts).toHaveLength(1);

    actor.send({ type: "RETRY" });
    await waitFor(
      actor,
      (snapshot) => snapshot.matches("idle") && attempts.length === 2,
    );
    expect(attempts[1]).toEqual(attempts[0]);
    actor.stop();
  });

  test("captures a separate serving player for suspensions", async () => {
    const persisted: DeepPartial<PlayerEvent>[] = [];
    const actor = createTestActor(async (event) => {
      persisted.push(event);
    });
    actor.start();

    actor.send({ ...START, eventGroup: "sanction" });
    actor.send({
      type: "PICK_SANCTION_EVENT_TYPE",
      eventType: "twoMinuteSuspension",
    });
    actor.send({ type: "PICK_PLAYER", playerId: P7 });
    expect(actor.getSnapshot().matches("pickingSuspensionServer")).toBe(true);
    actor.send({ type: "PICK_SUSPENSION_SERVER", playerId: P12 });
    await waitForPersistedIdle(actor, persisted);

    expect(persisted[0]).toMatchObject({
      eventType: "twoMinuteSuspension",
      playerId: P7,
      event: { servedById: P12 },
    });
    actor.stop();
  });

  test("records an end event against the selected suspension", async () => {
    const persisted: DeepPartial<PlayerEvent>[] = [];
    const actor = createTestActor(async (event) => {
      persisted.push(event);
    });
    actor.start();

    actor.send({ ...START, eventGroup: "sanction" });
    actor.send({
      type: "PICK_SANCTION_EVENT_TYPE",
      eventType: "twoMinuteSuspensionEnded",
    });
    expect(actor.getSnapshot().matches("pickingSuspensionToEnd")).toBe(true);
    actor.send({
      type: "PICK_SUSPENSION_TO_END",
      playerId: P7,
      suspensionId: testClientId(77),
    });
    await waitForPersistedIdle(actor, persisted);

    expect(persisted[0]).toMatchObject({
      eventType: "twoMinuteSuspensionEnded",
      playerId: P7,
      event: { suspensionId: testClientId(77) },
    });
    actor.stop();
  });
});

test("reviewed event retries keep the original ID and ignore duplicate commits", async () => {
  const attempts: DeepPartial<PlayerEvent>[] = [];
  const actor = createTestActor(async (input) => {
    attempts.push(input);
    if (attempts.length === 1) throw new Error("offline");
  });
  actor.start();
  const event: PlayerEvent = {
    id: START.id,
    game_id: START.game_id,
    sequence: null,
    playerId: P7,
    half: START.half,
    ellapsed_seconds: 42,
    eventType: "yellowCard",
    eventGroup: "sanction",
  };
  actor.send({ type: "COMMIT", playerEvent: event });
  actor.send({
    type: "COMMIT",
    playerEvent: { ...event, id: testClientId(20) },
  });
  await waitFor(actor, (s) => s.matches("persistFailed"));
  actor.send({ type: "RETRY" });
  await waitForPersistedIdle(actor, attempts, 2);
  expect(attempts).toEqual([event, event]);
  actor.stop();
});
