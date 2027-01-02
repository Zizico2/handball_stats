import { describe, expect, test } from "vitest";
import type { PlayerEvent } from "@/datamodel";
import { shotSituationSchema, shotZoneSchema } from "@/datamodel";
import type { DbGameEvent } from "@/db/index";
import { dbRowToGameEvent, playerEventToDbRow } from "@/db/index";
import { GAME_EVENTS_CSV_COLUMN_KEYS } from "@/db/playerEventCsv";
import { testClientId } from "@/testing/clientId";

const USER_ID = "test-user";
const PLAYER_7 = testClientId(70);
const PLAYER_12 = testClientId(120);

function shotEvent(zone: (typeof shotZoneSchema.options)[number]): PlayerEvent {
  return {
    id: testClientId(1),
    sequence: null,
    team: "us",
    playerId: PLAYER_7,
    gameId: testClientId(10),
    elapsedSeconds: 120,
    half: "firstHalf",
    eventType: "shot",
    event: {
      outcome: "goal",
      situation: "openPlay",
      zone,
      aim: "TopLeft",
    },
  };
}

function dbShotRow(overrides: Partial<DbGameEvent> = {}): DbGameEvent {
  return {
    id: 1,
    userId: USER_ID,
    clientId: testClientId(1),
    playerId: 101,
    gameId: 10,
    elapsedSeconds: 120,
    eventType: "shot",
    team: "us",
    half: "firstHalf",
    shotOutcome: "goal",
    shotSituation: "openPlay",
    shotZone: "9m",
    shotAim: "TopLeft",
    substitutionPlayerInId: null,
    suspensionServedById: null,
    suspensionEndedSuspensionId: null,
    scoreDelta: null,
    note: null,
    ...overrides,
  };
}

function suspensionEvent(): PlayerEvent {
  return {
    id: testClientId(2),
    sequence: null,
    team: "us",
    playerId: PLAYER_7,
    gameId: testClientId(10),
    elapsedSeconds: 300,
    half: "firstHalf",
    eventType: "twoMinuteSuspension",
    event: { servedById: PLAYER_12 },
  };
}

describe("gameEvent round trip", () => {
  test.each(shotZoneSchema.options)(
    "preserves zone %s through toDbRow and fromDbRow",
    (zone) => {
      const event = shotEvent(zone);
      const row = playerEventToDbRow(event, USER_ID, 10, { playerId: 101 });
      expect(row.shotZone).toBe(zone);
      expect(row.playerId).toBe(101);

      const parsed = dbRowToGameEvent(
        { ...dbShotRow(), ...row, id: 1 } as DbGameEvent,
        testClientId(10),
        { playerId: PLAYER_7 },
      );

      expect(parsed.eventType).toBe("shot");
      if (parsed.eventType === "shot") {
        expect(parsed.playerId).toBe(PLAYER_7);
        expect(parsed.event.zone).toBe(zone);
      }
    },
  );

  test.each(shotSituationSchema.options)(
    "preserves situation %s with null zone",
    (situation) => {
      const parsed = dbRowToGameEvent(
        dbShotRow({ shotSituation: situation, shotZone: null, shotAim: null }),
        testClientId(10),
        { playerId: PLAYER_7 },
      );
      expect(parsed).toMatchObject({
        eventType: "shot",
        event: { outcome: "goal", situation, zone: null, aim: null },
      });
    },
  );

  test("shot rows without shotOutcome fail to parse", () => {
    expect(() =>
      dbRowToGameEvent(
        dbShotRow({ shotOutcome: null, shotAim: null }),
        testClientId(10),
        { playerId: PLAYER_7 },
      ),
    ).toThrow();
  });

  test("round-trips opponentGoal and scoreAdjustment rows without playerId", () => {
    const opponentGoal = dbRowToGameEvent(
      dbShotRow({
        eventType: "opponentGoal",
        team: "opponent",
        playerId: null,
        shotOutcome: null,
        shotSituation: null,
        shotZone: null,
        shotAim: null,
        scoreDelta: 1,
      }),
      testClientId(10),
    );
    expect(opponentGoal).toMatchObject({
      eventType: "opponentGoal",
      team: "opponent",
      scoreDelta: 1,
    });

    const adjustment = dbRowToGameEvent(
      dbShotRow({
        eventType: "scoreAdjustment",
        team: "us",
        playerId: null,
        shotOutcome: null,
        shotSituation: null,
        shotZone: null,
        shotAim: null,
        scoreDelta: -1,
        note: "Hall scoreboard",
      }),
      testClientId(10),
    );
    expect(adjustment).toMatchObject({
      eventType: "scoreAdjustment",
      team: "us",
      scoreDelta: -1,
      note: "Hall scoreboard",
    });
  });

  test("GAME_EVENTS_CSV_COLUMN_KEYS includes player identity, shot axes, and score columns", () => {
    expect(GAME_EVENTS_CSV_COLUMN_KEYS).toContain("team");
    expect(GAME_EVENTS_CSV_COLUMN_KEYS).toContain("playerId");
    expect(GAME_EVENTS_CSV_COLUMN_KEYS).toContain("elapsedSeconds");
    expect(GAME_EVENTS_CSV_COLUMN_KEYS).toContain("shotOutcome");
    expect(GAME_EVENTS_CSV_COLUMN_KEYS).toContain("shotSituation");
    expect(GAME_EVENTS_CSV_COLUMN_KEYS).toContain("shotZone");
    expect(GAME_EVENTS_CSV_COLUMN_KEYS).toContain("shotAim");
    expect(GAME_EVENTS_CSV_COLUMN_KEYS).toContain("scoreDelta");
    expect(GAME_EVENTS_CSV_COLUMN_KEYS).toContain("note");
  });

  test("preserves suspension serving player ID through database round trip", () => {
    const event = suspensionEvent();
    const row = playerEventToDbRow(event, USER_ID, 10, {
      playerId: 101,
      suspensionServedById: 102,
    });
    expect(row.suspensionServedById).toBe(102);

    const parsed = dbRowToGameEvent(
      {
        ...dbShotRow(),
        ...row,
        id: 1,
        eventType: "twoMinuteSuspension",
        shotOutcome: null,
        shotSituation: null,
        shotZone: null,
        shotAim: null,
      } as DbGameEvent,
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
      team: "us",
      playerId: PLAYER_7,
      gameId: testClientId(10),
      elapsedSeconds: 420,
      half: "secondHalf",
      eventType: "twoMinuteSuspensionEnded",
      event: { suspensionId: testClientId(2) },
    };
    const row = playerEventToDbRow(event, USER_ID, 10, { playerId: 101 });
    expect(row.suspensionEndedSuspensionId).toBe(testClientId(2));

    const parsed = dbRowToGameEvent(
      {
        ...dbShotRow(),
        ...row,
        id: 2,
        shotOutcome: null,
        shotSituation: null,
        shotZone: null,
        shotAim: null,
      } as DbGameEvent,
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
      team: "us",
      playerId: PLAYER_7,
      gameId: testClientId(10),
      elapsedSeconds: 95,
      half: "firstHalf",
      eventType: "substitution",
      event: { playerInId: PLAYER_12 },
    };

    const row = playerEventToDbRow(event, USER_ID, 10, {
      playerId: 101,
      substitutionPlayerInId: 102,
    });
    expect(row.playerId).toBe(101);
    expect(row.substitutionPlayerInId).toBe(102);

    const parsed = dbRowToGameEvent(
      {
        ...dbShotRow(),
        ...row,
        id: 4,
        shotOutcome: null,
        shotSituation: null,
        shotZone: null,
        shotAim: null,
      } as DbGameEvent,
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
