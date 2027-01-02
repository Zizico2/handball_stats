import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as schema from "@/db/schema";
import { testClientId } from "@/testing/clientId";
import { getTestDb, resetAppTables } from "./db";

vi.mock("server-only", () => ({}));

vi.mock("@/server/db", () => ({
  getDb: async () => getTestDb(),
}));

const { gameEventsRoutes } = await import(
  "@/server/api/routes/collections/playerEvents"
);

const USER_ID = "user-player-events-patch";
const OTHER_USER = "user-player-events-other";
const TEAM_ID = testClientId(1);
const GAME_ID = testClientId(10);
const PLAYER_7_ID = testClientId(11);
const PLAYER_12_ID = testClientId(12);
const PLAYER_9_ID = testClientId(13);
const SHOT_ID = testClientId(50);

async function seedMatch() {
  const db = getTestDb();
  const [team] = await db
    .insert(schema.teams)
    .values({ userId: USER_ID, clientId: TEAM_ID, name: "Home" })
    .returning();
  const [p7, p12, p9] = await db
    .insert(schema.teamPlayers)
    .values([
      {
        userId: USER_ID,
        clientId: PLAYER_7_ID,
        teamId: team.id,
        name: "Alex",
        number: 7,
      },
      {
        userId: USER_ID,
        clientId: PLAYER_12_ID,
        teamId: team.id,
        name: "Blake",
        number: 12,
      },
      {
        userId: USER_ID,
        clientId: PLAYER_9_ID,
        teamId: team.id,
        name: "Casey",
        number: 9,
      },
    ])
    .returning();
  const [game] = await db
    .insert(schema.games)
    .values({
      userId: USER_ID,
      clientId: GAME_ID,
      homeTeamId: team.id,
      createdAt: "2026-01-02T00:00:00.000Z",
      clockPhase: "firstHalf",
      clockAccumulatedMs: 60_000,
    })
    .returning();
  await db.insert(schema.gamePlayers).values([
    {
      userId: USER_ID,
      gameId: game.id,
      teamPlayerId: p7.id,
      name: "Alex",
      number: 7,
    },
    {
      userId: USER_ID,
      gameId: game.id,
      teamPlayerId: p12.id,
      name: "Blake",
      number: 12,
    },
  ]);
  await db.insert(schema.gameEvents).values({
    userId: USER_ID,
    clientId: SHOT_ID,
    playerId: p7.id,
    gameId: game.id,
    elapsedSeconds: 42,
    eventType: "shot",
    half: "firstHalf",
    shotOutcome: "goal",
    shotSituation: null,
    shotZone: null,
    shotAim: null,
  });
  return { game, p7, p12, p9 };
}

function patchEvent(id: string, body: unknown, userId = USER_ID) {
  return gameEventsRoutes.request(
    `/${id}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { userId },
  );
}

describe("game-events PATCH API & shot CHECK constraints (libSQL)", () => {
  let seeded: Awaited<ReturnType<typeof seedMatch>>;

  beforeEach(async () => {
    await resetAppTables();
    seeded = await seedMatch();
  });

  test("enriches a quick goal (null origin) with situation, zone, aim, and shooter", async () => {
    const res = await patchEvent(SHOT_ID, {
      eventType: "shot",
      playerId: PLAYER_12_ID,
      event: {
        outcome: "goal",
        situation: "openPlay",
        zone: "leftWing",
        aim: "TopLeft",
      },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: SHOT_ID,
      playerId: PLAYER_12_ID,
      elapsedSeconds: 42,
      eventType: "shot",
      event: {
        outcome: "goal",
        situation: "openPlay",
        zone: "leftWing",
        aim: "TopLeft",
      },
    });
  });

  test("supports set-piece shots with null zone and unknown open-play zone", async () => {
    const sevenMeter = await patchEvent(SHOT_ID, {
      eventType: "shot",
      playerId: PLAYER_7_ID,
      event: {
        outcome: "post",
        situation: "sevenMeter",
        zone: null,
        aim: null,
      },
    });
    expect(sevenMeter.status).toBe(200);
    expect(await sevenMeter.json()).toMatchObject({
      event: {
        outcome: "post",
        situation: "sevenMeter",
        zone: null,
        aim: null,
      },
    });

    const unknownZone = await patchEvent(SHOT_ID, {
      eventType: "shot",
      playerId: PLAYER_7_ID,
      event: {
        outcome: "saved",
        situation: "openPlay",
        zone: "unknown",
        aim: "BottomRight",
      },
    });
    expect(unknownZone.status).toBe(200);
    expect(await unknownZone.json()).toMatchObject({
      event: {
        outcome: "saved",
        situation: "openPlay",
        zone: "unknown",
        aim: "BottomRight",
      },
    });
  });

  test("rejects toggling goal off when reconciled score would become negative", async () => {
    const db = getTestDb();
    await db.insert(schema.gameEvents).values({
      userId: USER_ID,
      clientId: testClientId(99),
      gameId: seeded.game.id,
      half: "firstHalf",
      elapsedSeconds: 50,
      eventType: "scoreAdjustment",
      team: "us",
      playerId: null,
      scoreDelta: -1,
    });

    const blocked = await patchEvent(SHOT_ID, {
      eventType: "shot",
      playerId: PLAYER_7_ID,
      event: { outcome: "saved", situation: null, zone: null, aim: null },
    });
    expect(blocked.status).toBe(409);

    const [row] = await db
      .select()
      .from(schema.gameEvents)
      .where(eq(schema.gameEvents.clientId, SHOT_ID));
    expect(row.shotOutcome).toBe("goal");
  });

  test("rejects non-roster player, disqualified player, wrong eventType, and cross-user access", async () => {
    const db = getTestDb();
    const nonRoster = await patchEvent(SHOT_ID, {
      eventType: "shot",
      playerId: PLAYER_9_ID,
      event: { outcome: "goal", situation: null, zone: null, aim: null },
    });
    expect(nonRoster.status).toBe(400);

    await db.insert(schema.gameEvents).values({
      userId: USER_ID,
      clientId: testClientId(51),
      playerId: seeded.p12.id,
      gameId: seeded.game.id,
      elapsedSeconds: 45,
      eventType: "redCard",
      half: "firstHalf",
    });
    const disqualified = await patchEvent(SHOT_ID, {
      eventType: "shot",
      playerId: PLAYER_12_ID,
      event: { outcome: "goal", situation: null, zone: null, aim: null },
    });
    expect(disqualified.status).toBe(409);

    const wrongType = await patchEvent(SHOT_ID, {
      eventType: "lostBall",
      playerId: PLAYER_7_ID,
    });
    expect(wrongType.status).toBe(400);

    const otherUser = await patchEvent(
      SHOT_ID,
      {
        eventType: "shot",
        playerId: PLAYER_7_ID,
        event: {
          outcome: "goal",
          situation: "openPlay",
          zone: "pivot",
          aim: null,
        },
      },
      OTHER_USER,
    );
    expect(otherUser.status).toBe(409);
  });

  test("SQLite CHECK constraints enforce strict shot and unified event invariants", async () => {
    const db = getTestDb();
    const base = {
      userId: USER_ID,
      playerId: seeded.p7.id,
      gameId: seeded.game.id,
      elapsedSeconds: 55,
      half: "firstHalf" as const,
    };

    // Shot without shot_outcome fails
    await expect(
      db.insert(schema.gameEvents).values({
        ...base,
        clientId: testClientId(60),
        eventType: "shot",
        shotOutcome: null,
      }),
    ).rejects.toThrow();

    // Shot with aim and non-on-target outcome fails
    await expect(
      db.insert(schema.gameEvents).values({
        ...base,
        clientId: testClientId(62),
        eventType: "shot",
        shotOutcome: "missed",
        shotAim: "TopLeft",
      }),
    ).rejects.toThrow();

    // Shot with zone on sevenMeter (zone-less situation) fails
    await expect(
      db.insert(schema.gameEvents).values({
        ...base,
        clientId: testClientId(63),
        eventType: "shot",
        shotOutcome: "goal",
        shotSituation: "sevenMeter",
        shotZone: "9m",
      }),
    ).rejects.toThrow();

    // Shot with invalid zone enum fails
    await expect(
      db.insert(schema.gameEvents).values({
        ...base,
        clientId: testClientId(64),
        eventType: "shot",
        shotOutcome: "goal",
        shotZone: "midfield",
      }),
    ).rejects.toThrow();

    // Non-shot with shot columns populated fails
    await expect(
      db.insert(schema.gameEvents).values({
        ...base,
        clientId: testClientId(65),
        eventType: "lostBall",
        shotOutcome: "goal",
      }),
    ).rejects.toThrow();

    // Score event with playerId populated fails
    await expect(
      db.insert(schema.gameEvents).values({
        ...base,
        clientId: testClientId(66),
        eventType: "opponentGoal",
        team: "opponent",
        scoreDelta: 1,
      }),
    ).rejects.toThrow();
  });
});
