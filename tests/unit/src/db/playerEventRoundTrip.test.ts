import { describe, expect, test } from "vitest";
import type { PlayerEvent } from "@/datamodel";
import { shotPosition } from "@/datamodel";
import type { DbPlayerEvent } from "@/db/index";
import { dbRowToPlayerEvent, playerEventToDbRow } from "@/db/index";
import { PLAYER_EVENTS_CSV_COLUMN_KEYS } from "@/db/playerEventCsv";
import { testClientId } from "@/testing/clientId";

const USER_ID = "test-user";
const PLAYER_7 = testClientId(70);
const PLAYER_12 = testClientId(120);

function shotEvent(
  position: (typeof shotPosition.options)[number],
): PlayerEvent {
  return {
    id: testClientId(1),
    sequence: null,
    playerId: PLAYER_7,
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
    playerId: 101,
    gameId: 10,
    ellapsedSeconds: 120,
    eventType: "shot",
    eventGroup: "attack",
    half: "firstHalf",
    shotGoal: true,
    shotDirection: "OnTarget",
    shotAim: "TopLeft",
    shotPosition: "9m+",
    substitutionPlayerInId: null,
    suspensionServedById: null,
    suspensionEndedSuspensionId: null,
    ...overrides,
  };
}

function suspensionEvent(): PlayerEvent {
  return {
    id: testClientId(2),
    sequence: null,
    playerId: PLAYER_7,
    game_id: testClientId(10),
    ellapsed_seconds: 300,
    half: "firstHalf",
    eventType: "twoMinuteSuspension",
    eventGroup: "sanction",
    event: { servedById: PLAYER_12 },
  };
}

describe("playerEvent round trip", () => {
  test.each(shotPosition.options)(
    "preserves position %s through toDbRow and fromDbRow",
    (position) => {
      const event = shotEvent(position);
      const row = playerEventToDbRow(event, USER_ID, 10, { playerId: 101 });
      expect(row.shotPosition).toBe(position);
      expect(row.playerId).toBe(101);

      const parsed = dbRowToPlayerEvent(
        { ...dbShotRow(), ...row, id: 1 } as DbPlayerEvent,
        testClientId(10),
        { playerId: PLAYER_7 },
      );

      expect(parsed.eventType).toBe("shot");
      expect(parsed.playerId).toBe(PLAYER_7);
      if (parsed.eventType === "shot") {
        expect(parsed.event.position).toBe(position);
      }
    },
  );

  test("shot rows without shotPosition parse with position null", () => {
    const parsed = dbRowToPlayerEvent(
      dbShotRow({ shotPosition: null, shotAim: null }),
      testClientId(10),
      { playerId: PLAYER_7 },
    );
    expect(parsed).toMatchObject({
      eventType: "shot",
      event: { goal: true, direction: "OnTarget", position: null },
    });
  });

  test("shot rows without shotDirection fail to parse", () => {
    expect(() =>
      dbRowToPlayerEvent(
        dbShotRow({ shotDirection: null, shotAim: null }),
        testClientId(10),
        { playerId: PLAYER_7 },
      ),
    ).toThrow();
  });

  test("PLAYER_EVENTS_CSV_COLUMN_KEYS includes player identity and event columns", () => {
    expect(PLAYER_EVENTS_CSV_COLUMN_KEYS).toContain("playerId");
    expect(PLAYER_EVENTS_CSV_COLUMN_KEYS).toContain("playerNumber");
    expect(PLAYER_EVENTS_CSV_COLUMN_KEYS).toContain("playerName");
    expect(PLAYER_EVENTS_CSV_COLUMN_KEYS).toContain("shotPosition");
    expect(PLAYER_EVENTS_CSV_COLUMN_KEYS).toContain("suspensionServedById");
    expect(PLAYER_EVENTS_CSV_COLUMN_KEYS).toContain(
      "suspensionEndedSuspensionId",
    );
  });

  test("preserves suspension serving player ID through database round trip", () => {
    const event = suspensionEvent();
    const row = playerEventToDbRow(event, USER_ID, 10, {
      playerId: 101,
      suspensionServedById: 102,
    });
    expect(row.suspensionServedById).toBe(102);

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
      { playerId: PLAYER_7, servedById: PLAYER_12 },
    );

    expect(parsed).toMatchObject({
      eventType: "twoMinuteSuspension",
      playerId: PLAYER_7,
      event: { servedById: PLAYER_12 },
    });
  });

  test("preserves suspension end references through database round trip", () => {
    const event: PlayerEvent = {
      id: testClientId(3),
      sequence: null,
      playerId: PLAYER_7,
      game_id: testClientId(10),
      ellapsed_seconds: 420,
      half: "secondHalf",
      eventType: "twoMinuteSuspensionEnded",
      eventGroup: "sanction",
      event: { suspensionId: testClientId(2) },
    };
    const row = playerEventToDbRow(event, USER_ID, 10, { playerId: 101 });
    expect(row.suspensionEndedSuspensionId).toBe(testClientId(2));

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
      { playerId: PLAYER_7 },
    );
    expect(parsed).toMatchObject({
      eventType: "twoMinuteSuspensionEnded",
      playerId: PLAYER_7,
      event: { suspensionId: testClientId(2) },
    });
  });

  test("preserves substitution playerInId through database round trip", () => {
    const event: PlayerEvent = {
      id: testClientId(4),
      sequence: null,
      playerId: PLAYER_7,
      game_id: testClientId(10),
      ellapsed_seconds: 95,
      half: "firstHalf",
      eventType: "substitution",
      eventGroup: "substitution",
      event: { playerInId: PLAYER_12 },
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
      { playerId: PLAYER_7, playerInId: PLAYER_12 },
    );

    expect(parsed).toMatchObject({
      playerId: PLAYER_7,
      eventType: "substitution",
      event: { playerInId: PLAYER_12 },
    });
  });
});

test("legacy blocked goals remain readable without changing the score", () => {
  expect(
    dbRowToPlayerEvent(
      dbShotRow({ shotGoal: true, shotDirection: "Blocked", shotAim: null }),
      testClientId(10),
      { playerId: PLAYER_7 },
    ),
  ).toMatchObject({ event: { goal: true, direction: "OnTarget" } });
});
