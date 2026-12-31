import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { StartGameBody, StartGameResult } from "@/datamodel";
import * as schema from "@/db/schema";
import { insertGameAndActiveMarkerAtomic } from "@/server/startGame";
import { testClientId } from "@/testing/clientId";
import { getTestDb, resetAppTables } from "./db";

vi.mock("server-only", () => ({}));

vi.mock("@/server/db", () => ({
  getDb: async () => getTestDb(),
}));

const { gamesRoutes } = await import("@/server/api/routes/collections/games");

const USER_ID = "user-start-game";
const TEAM_ID = testClientId(1);
const GAME_ID = testClientId(10);
const SECOND_GAME_ID = testClientId(11);
const MISSING_TEAM_ID = testClientId(999);

async function seedTeam() {
  const db = getTestDb();
  const [team] = await db
    .insert(schema.teams)
    .values({ userId: USER_ID, clientId: TEAM_ID, name: "Home" })
    .returning();
  await db.insert(schema.teamPlayers).values({
    userId: USER_ID,
    clientId: testClientId(2),
    teamId: team.id,
    name: "Alex",
    number: 7,
  });
}

function startRequest(body: StartGameBody) {
  return gamesRoutes.request(
    "/start",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { userId: USER_ID },
  );
}

describe("games start API (libSQL)", () => {
  beforeEach(async () => {
    await resetAppTables();
    await seedTeam();
  });

  test("rejects stale squads and snapshots only selected players for an away practice", async () => {
    const db = getTestDb();
    const [team] = await db
      .select()
      .from(schema.teams)
      .where(eq(schema.teams.userId, USER_ID));
    await db.insert(schema.teamPlayers).values({
      userId: USER_ID,
      teamId: team.id,
      clientId: testClientId(3),
      number: 11,
      name: "Rita",
    });
    const options = {
      opponentName: "Porto",
      isHome: false,
      matchMode: "practice",
      halfDurationMinutes: 18,
    } as const;
    const game = {
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-01-02T00:00:00.000Z",
      ...options,
    };
    expect(
      (
        await startRequest({
          ...game,
          squadIds: [testClientId(3), testClientId(99)],
        })
      ).status,
    ).toBe(409);
    const response = await startRequest({
      ...game,
      squadIds: [testClientId(3)],
    });
    expect(await response.json()).toMatchObject({
      game: options,
      activeGame: options,
    });
    const updated = await gamesRoutes.request(
      "/",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([{ ...game, opponentName: "Braga" }]),
      },
      { userId: USER_ID },
    );
    expect(updated.status).toBe(200);
    expect(
      await db
        .select({ name: schema.gamePlayers.name })
        .from(schema.gamePlayers)
        .where(eq(schema.gamePlayers.userId, USER_ID)),
    ).toEqual([{ name: "Rita" }]);
  });
  test("POST /start creates game and active-game atomically", async () => {
    const res = await startRequest({
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-01-02T00:00:00.000Z",
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as StartGameResult;
    const defaults = {
      opponentName: "Opponent",
      isHome: true,
      halfDurationMinutes: 30,
      matchMode: "match",
    };
    expect(body).toEqual({
      game: {
        ...defaults,
        id: GAME_ID,
        homeTeamId: TEAM_ID,
        createdAt: "2026-01-02T00:00:00.000Z",
      },
      activeGame: {
        ...defaults,
        id: 1,
        gameId: GAME_ID,
        homeTeamId: TEAM_ID,
        clock: {
          phase: "notStarted",
          accumulatedMs: 0,
          runningSinceMs: null,
          firstHalfDurationMs: null,
          version: 0,
        },
      },
    });

    const db = getTestDb();
    const games = await db
      .select()
      .from(schema.games)
      .where(eq(schema.games.userId, USER_ID));
    const active = await db
      .select()
      .from(schema.activeGame)
      .where(eq(schema.activeGame.userId, USER_ID));

    expect(games).toHaveLength(1);
    expect(active).toHaveLength(1);
    expect(active[0].gameId).toBe(games[0].id);
  });

  test("POST /start returns 409 when an active game already exists", async () => {
    await startRequest({
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-01-02T00:00:00.000Z",
    });

    const res = await startRequest({
      id: SECOND_GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-01-03T00:00:00.000Z",
    });

    expect(res.status).toBe(409);

    const db = getTestDb();
    const games = await db
      .select()
      .from(schema.games)
      .where(eq(schema.games.userId, USER_ID));
    expect(games).toHaveLength(1);
    expect(games[0].clientId).toBe(GAME_ID);
  });

  test("POST /start returns 404 when home team is missing", async () => {
    const res = await startRequest({
      id: GAME_ID,
      homeTeamId: MISSING_TEAM_ID,
      createdAt: "2026-01-02T00:00:00.000Z",
    });

    expect(res.status).toBe(404);

    const db = getTestDb();
    const games = await db.select().from(schema.games);
    const gamePlayers = await db.select().from(schema.gamePlayers);
    const active = await db.select().from(schema.activeGame);
    expect(games).toHaveLength(0);
    expect(gamePlayers).toHaveLength(0);
    expect(active).toHaveLength(0);
  });

  test("POST /start returns 400 when the roster is empty", async () => {
    const db = getTestDb();
    await db.delete(schema.teamPlayers);

    const res = await startRequest({
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-01-02T00:00:00.000Z",
    });

    expect(res.status).toBe(400);

    const games = await db.select().from(schema.games);
    const gamePlayers = await db.select().from(schema.gamePlayers);
    const active = await db.select().from(schema.activeGame);
    expect(games).toHaveLength(0);
    expect(gamePlayers).toHaveLength(0);
    expect(active).toHaveLength(0);
  });

  test("failed active-game write rolls back the game row", async () => {
    const db = getTestDb();
    const team = await db
      .select()
      .from(schema.teams)
      .where(eq(schema.teams.clientId, TEAM_ID))
      .get();
    if (!team) throw new Error("Seeded team was not found");

    await expect(
      insertGameAndActiveMarkerAtomic(
        db,
        {
          userId: USER_ID,
          clientId: GAME_ID,
          homeTeamId: team.id,
          createdAt: "2026-01-02T00:00:00.000Z",
        },
        USER_ID,
        GAME_ID,
        999,
      ),
    ).rejects.toThrow();

    const games = await db.select().from(schema.games);
    const gamePlayers = await db.select().from(schema.gamePlayers);
    const active = await db.select().from(schema.activeGame);
    expect(games).toHaveLength(0);
    expect(gamePlayers).toHaveLength(0);
    expect(active).toHaveLength(0);
  });

  test("concurrent starts: loser gets 409, not 500", async () => {
    const [first, second] = await Promise.all([
      startRequest({
        id: GAME_ID,
        homeTeamId: TEAM_ID,
        createdAt: "2026-01-02T00:00:00.000Z",
      }),
      startRequest({
        id: SECOND_GAME_ID,
        homeTeamId: TEAM_ID,
        createdAt: "2026-01-03T00:00:00.000Z",
      }),
    ]);

    const statuses = [first.status, second.status].toSorted((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const db = getTestDb();
    const games = await db
      .select()
      .from(schema.games)
      .where(eq(schema.games.userId, USER_ID));
    const active = await db
      .select()
      .from(schema.activeGame)
      .where(eq(schema.activeGame.userId, USER_ID));

    expect(games).toHaveLength(1);
    expect(active).toHaveLength(1);
  });
});
