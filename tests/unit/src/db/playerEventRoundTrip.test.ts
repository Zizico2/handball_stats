import { describe, expect, test } from "vitest";
import type { PlayerEvent } from "@/datamodel";
import { shotPosition } from "@/datamodel";
import type { DbPlayerEvent } from "@/db/index";
import { dbRowToPlayerEvent, playerEventToDbRow } from "@/db/index";
import { PLAYER_EVENTS_CSV_COLUMN_KEYS } from "@/db/playerEventCsv";
import { testClientId } from "@/testing/clientId";

const USER_ID = "test-user";

function shotEvent(
  position: (typeof shotPosition.options)[number],
): PlayerEvent {
  return {
    id: testClientId(1),
    sequence: null,
    player: 7,
    game_id: testClientId(10),
    ellapsed_seconds: 120,
    half: "firstHalf",
    eventType: "shot",
    eventGroup: "attack",
    event: {
      goal: true,
      direction: "OnTarget",
      aim: "TopLeft",
      position,
    },
  };
}

function dbShotRow(overrides: Partial<DbPlayerEvent> = {}): DbPlayerEvent {
  return {
    id: 1,
    userId: USER_ID,
    clientId: testClientId(1),
    player: 7,
    playerId: null,
    gameId: 10,
    ellapsedSeconds: 120,
    eventType: "shot",
    eventGroup: "attack",
    half: "firstHalf",
    shotGoal: true,
    shotDirection: "OnTarget",
    shotAim: "TopLeft",
    shotPosition: "9m+",
    substitutionPlayerIn: null,
    substitutionPlayerInId: null,
    suspensionServedBy: null,
    suspensionServedById: null,
    suspensionEndedSuspensionId: null,
    ...overrides,
  };
}

function suspensionEvent(): PlayerEvent {
  return {
    id: testClientId(2),
    sequence: null,
    player: 7,
    game_id: testClientId(10),
    ellapsed_seconds: 300,
    half: "firstHalf",
    eventType: "twoMinuteSuspension",
    eventGroup: "sanction",
    event: { servedBy: 12 },
  };
}

describe("playerEvent shot position round trip", () => {
  test.each(shotPosition.options)(
    "preserves position %s through toDbRow and fromDbRow",
    (position) => {
      const event = shotEvent(position);
      const row = playerEventToDbRow(event, USER_ID, 10);
      expect(row.shotPosition).toBe(position);

      const parsed = dbRowToPlayerEvent(
        { ...dbShotRow(), ...row, id: 1 } as DbPlayerEvent,
        testClientId(10),
      );

      expect(parsed.eventType).toBe("shot");
      if (parsed.eventType === "shot") {
        expect(parsed.event.position).toBe(position);
      }
    },
  );

  test("shot rows without shotPosition fail to parse", () => {
    expect(() =>
      dbRowToPlayerEvent(dbShotRow({ shotPosition: null }), testClientId(10)),
    ).toThrow();
  });

  test("PLAYER_EVENTS_CSV_COLUMN_KEYS includes shotPosition", () => {
    expect(PLAYER_EVENTS_CSV_COLUMN_KEYS).toContain("shotPosition");
  });

  test("preserves suspension serving player through database round trip", () => {
    const event = suspensionEvent();
    const row = playerEventToDbRow(event, USER_ID, 10);
    expect(row.suspensionServedBy).toBe(12);

    const parsed = dbRowToPlayerEvent(
      {
        ...dbShotRow(),
        ...row,
        id: 1,
        eventType: "twoMinuteSuspension",
        eventGroup: "sanction",
        shotGoal: null,
        shotDirection: null,
        shotAim: null,
        shotPosition: null,
      } as DbPlayerEvent,
      testClientId(10),
    );

    expect(parsed).toMatchObject({
      eventType: "twoMinuteSuspension",
      player: 7,
      event: { servedBy: 12 },
    });
  });

  test("preserves suspension end references and exports lifecycle columns", () => {
    const event: PlayerEvent = {
      id: testClientId(3),
      sequence: null,
      player: 7,
      game_id: testClientId(10),
      ellapsed_seconds: 420,
      half: "secondHalf",
      eventType: "twoMinuteSuspensionEnded",
      eventGroup: "sanction",
      event: { suspensionId: testClientId(2) },
    };
    const row = playerEventToDbRow(event, USER_ID, 10);
    expect(row.suspensionEndedSuspensionId).toBe(testClientId(2));
    expect(PLAYER_EVENTS_CSV_COLUMN_KEYS).toContain("suspensionServedBy");
    expect(PLAYER_EVENTS_CSV_COLUMN_KEYS).toContain(
      "suspensionEndedSuspensionId",
    );

    const parsed = dbRowToPlayerEvent(
      {
        ...dbShotRow(),
        ...row,
        id: 2,
        shotGoal: null,
        shotDirection: null,
        shotAim: null,
        shotPosition: null,
      } as DbPlayerEvent,
      testClientId(10),
    );
    expect(parsed).toMatchObject({
      eventType: "twoMinuteSuspensionEnded",
      player: 7,
      event: { suspensionId: testClientId(2) },
    });
  });
});
test("legacy blocked goals remain readable without changing the score", () => {
  expect(
    dbRowToPlayerEvent(
      dbShotRow({ shotGoal: true, shotDirection: "Blocked", shotAim: null }),
      testClientId(10),
    ),
  ).toMatchObject({ event: { goal: true, direction: "OnTarget" } });
});

test("preserves resolved stable player IDs through database round trip", () => {
  const actorId = testClientId(21);
  const subInId = testClientId(22);
  const event: PlayerEvent = {
    id: testClientId(4),
    sequence: null,
    player: 7,
    playerId: actorId,
    game_id: testClientId(10),
    ellapsed_seconds: 95,
    half: "firstHalf",
    eventType: "substitution",
    eventGroup: "substitution",
    event: { playerIn: 12, playerInId: subInId },
  };

  const row = playerEventToDbRow(event, USER_ID, 10, {
    playerId: 101,
    substitutionPlayerInId: 102,
  });
  expect(row.playerId).toBe(101);
  expect(row.substitutionPlayerInId).toBe(102);

  const parsed = dbRowToPlayerEvent(
    {
      ...dbShotRow(),
      ...row,
      id: 4,
      shotGoal: null,
      shotDirection: null,
      shotAim: null,
      shotPosition: null,
    } as DbPlayerEvent,
    testClientId(10),
    { playerId: actorId, playerInId: subInId },
  );

  expect(parsed).toMatchObject({
    player: 7,
    playerId: actorId,
    eventType: "substitution",
    event: { playerIn: 12, playerInId: subInId },
  });
});
