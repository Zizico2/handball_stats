import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as schema from "@/db/schema";
import { testClientId } from "@/testing/clientId";
import { getTestDb, resetAppTables } from "./db";

vi.mock("server-only", () => ({}));

vi.mock("@/server/db", () => ({
  getDb: async () => getTestDb(),
}));

const { playerEventsRoutes } = await import(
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
  await db.insert(schema.playerEvents).values({
    userId: USER_ID,
    clientId: SHOT_ID,
    playerId: p7.id,
    gameId: game.id,
    ellapsedSeconds: 42,
    eventType: "shot",
    eventGroup: "attack",
    half: "firstHalf",
    shotGoal: true,
    shotDirection: "OnTarget",
    shotPosition: null,
    shotAim: null,
  });
  return { game, p7, p12, p9 };
}

function patchEvent(id: string, body: unknown, userId = USER_ID) {
  return playerEventsRoutes.request(
    `/${id}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { userId },
  );
}

describe("player-events PATCH API & shot CHECK constraints (libSQL)", () => {
  let seeded: Awaited<ReturnType<typeof seedMatch>>;

  beforeEach(async () => {
    await resetAppTables();
    seeded = await seedMatch();
  });

  test("enriches a quick goal (null position) with position, aim, and shooter", async () => {
    const res = await patchEvent(SHOT_ID, {
      eventType: "shot",
      playerId: PLAYER_12_ID,
      event: {
        goal: true,
        direction: "OnTarget",
        position: "leftWing",
        aim: "TopLeft",
      },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: SHOT_ID,
      playerId: PLAYER_12_ID,
      ellapsed_seconds: 42,
      eventType: "shot",
      event: {
        goal: true,
        direction: "OnTarget",
        position: "leftWing",
        aim: "TopLeft",
      },
    });
  });

  test("can clear shot position back to null and toggle goal to saved/miss", async () => {
    const res = await patchEvent(SHOT_ID, {
      eventType: "shot",
      playerId: PLAYER_7_ID,
      event: {
        goal: false,
        direction: "Post",
        position: null,
      },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      event: { goal: false, direction: "Post", position: null },
    });
  });

  test("rejects toggling goal off when reconciled score would become negative", async () => {
    const db = getTestDb();
    await db.insert(schema.matchEvents).values({
      userId: USER_ID,
      clientId: testClientId(99),
      gameId: seeded.game.id,
      half: "firstHalf",
      ellapsedSeconds: 50,
      eventType: "scoreAdjustment",
      team: "us",
      scoreDelta: -1,
    });

    const blocked = await patchEvent(SHOT_ID, {
      eventType: "shot",
      playerId: PLAYER_7_ID,
      event: { goal: false, direction: "OnTarget", position: null },
    });
    expect(blocked.status).toBe(409);

    const [row] = await db
      .select()
      .from(schema.playerEvents)
      .where(eq(schema.playerEvents.clientId, SHOT_ID));
    expect(row.shotGoal).toBe(true);
  });

  test("rejects non-roster player, disqualified player, wrong eventType, and cross-user access", async () => {
    const db = getTestDb();
    const nonRoster = await patchEvent(SHOT_ID, {
      eventType: "shot",
      playerId: PLAYER_9_ID,
      event: { goal: true, direction: "OnTarget", position: null },
    });
    expect(nonRoster.status).toBe(400);

    await db.insert(schema.playerEvents).values({
      userId: USER_ID,
      clientId: testClientId(51),
      playerId: seeded.p12.id,
      gameId: seeded.game.id,
      ellapsedSeconds: 45,
      eventType: "redCard",
      eventGroup: "sanction",
      half: "firstHalf",
    });
    const disqualified = await patchEvent(SHOT_ID, {
      eventType: "shot",
      playerId: PLAYER_12_ID,
      event: { goal: true, direction: "OnTarget", position: null },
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
        event: { goal: true, direction: "OnTarget", position: "pivot" },
      },
      OTHER_USER,
    );
    expect(otherUser.status).toBe(409);
  });

  test("SQLite CHECK constraints enforce strict shot invariants", async () => {
    const db = getTestDb();
    const base = {
      userId: USER_ID,
      playerId: seeded.p7.id,
      gameId: seeded.game.id,
      ellapsedSeconds: 55,
      half: "firstHalf",
    };

    // Shot without shot_goal fails
    await expect(
      db.insert(schema.playerEvents).values({
        ...base,
        clientId: testClientId(60),
        eventType: "shot",
        eventGroup: "attack",
        shotGoal: null,
        shotDirection: "OnTarget",
      }),
    ).rejects.toThrow();

    // Shot with goal=true and direction!='OnTarget' fails
    await expect(
      db.insert(schema.playerEvents).values({
        ...base,
        clientId: testClientId(61),
        eventType: "shot",
        eventGroup: "attack",
        shotGoal: true,
        shotDirection: "Post",
      }),
    ).rejects.toThrow();

    // Shot with aim and direction!='OnTarget' fails
    await expect(
      db.insert(schema.playerEvents).values({
        ...base,
        clientId: testClientId(62),
        eventType: "shot",
        eventGroup: "attack",
        shotGoal: false,
        shotDirection: "OffTarget",
        shotAim: "TopLeft",
      }),
    ).rejects.toThrow();

    // Shot with invalid position enum fails
    await expect(
      db.insert(schema.playerEvents).values({
        ...base,
        clientId: testClientId(63),
        eventType: "shot",
        eventGroup: "attack",
        shotGoal: true,
        shotDirection: "OnTarget",
        shotPosition: "midfield",
      }),
    ).rejects.toThrow();

    // Non-shot with shot columns populated fails
    await expect(
      db.insert(schema.playerEvents).values({
        ...base,
        clientId: testClientId(64),
        eventType: "lostBall",
        eventGroup: "attack",
        shotGoal: true,
      }),
    ).rejects.toThrow();
  });
});
