import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as schema from "@/db/schema";
import { startGame } from "@/server/startGame";
import { testClientId } from "@/testing/clientId";
import { getTestDb, resetAppTables } from "./db";

vi.mock("server-only", () => ({}));

vi.mock("@/server/db", () => ({
  getDb: async () => getTestDb(),
}));

const { gameLineupsRoutes } = await import(
  "@/server/api/routes/collections/gameLineups"
);
const { teamPlayersRoutes } = await import(
  "@/server/api/routes/collections/teamPlayers"
);
const { gamePlayersRoutes } = await import(
  "@/server/api/routes/collections/gamePlayers"
);

const USER_ID = "user-game-lineups";
const TEAM_ID = testClientId(1);
const GAME_ID = testClientId(10);
const GK_ID = testClientId(11);
const WING_ID = testClientId(12);
const PIVOT_ID = testClientId(13);

async function seedRoster() {
  const db = getTestDb();
  await db.insert(schema.teams).values({
    userId: USER_ID,
    clientId: TEAM_ID,
    name: "Home",
  });
  const res = await teamPlayersRoutes.request(
    "/",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([
        {
          id: GK_ID,
          teamId: TEAM_ID,
          name: "Diogo",
          number: 1,
          isGoalkeeper: true,
        },
        {
          id: WING_ID,
          teamId: TEAM_ID,
          name: "Alex",
          number: 7,
          isGoalkeeper: false,
        },
        {
          id: PIVOT_ID,
          teamId: TEAM_ID,
          name: "Blake",
          number: 12,
        },
      ]),
    },
    { userId: USER_ID },
  );
  expect(res.status).toBe(200);
}

describe("game-lineups API & goalkeeper snapshots (libSQL)", () => {
  beforeEach(resetAppTables);

  test("snapshots isGoalkeeper on game start and supports editing isGoalkeeper on team roster", async () => {
    await seedRoster();
    const db = getTestDb();

    await startGame(db, USER_ID, {
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2027-01-01T12:00:00.000Z",
    });

    const gamePlayersRes = await gamePlayersRoutes.request(
      "/",
      { method: "GET" },
      { userId: USER_ID },
    );
    expect(gamePlayersRes.status).toBe(200);
    expect(await gamePlayersRes.json()).toEqual([
      {
        id: GK_ID,
        gameId: GAME_ID,
        name: "Diogo",
        number: 1,
        isGoalkeeper: true,
      },
      {
        id: WING_ID,
        gameId: GAME_ID,
        name: "Alex",
        number: 7,
        isGoalkeeper: false,
      },
      {
        id: PIVOT_ID,
        gameId: GAME_ID,
        name: "Blake",
        number: 12,
        isGoalkeeper: false,
      },
    ]);

    // Toggling isGoalkeeper on team_players updates future roster without mutating snapshot.
    const patchRes = await teamPlayersRoutes.request(
      `/${WING_ID}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isGoalkeeper: true }),
      },
      { userId: USER_ID },
    );
    expect(patchRes.status).toBe(204);

    const teamRes = await teamPlayersRoutes.request(
      "/",
      { method: "GET" },
      { userId: USER_ID },
    );
    expect(await teamRes.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: WING_ID, isGoalkeeper: true }),
      ]),
    );

    const snapshotAfterEdit = await gamePlayersRoutes.request(
      "/",
      { method: "GET" },
      { userId: USER_ID },
    );
    expect(await snapshotAfterEdit.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: WING_ID, isGoalkeeper: false }),
      ]),
    );
  });

  test("PUT /game-lineups atomically replaces starters and enforces phase & duplicate rules", async () => {
    await seedRoster();
    const db = getTestDb();

    await startGame(db, USER_ID, {
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2027-01-01T12:00:00.000Z",
    });

    const dupRes = await gameLineupsRoutes.request(
      `/${GAME_ID}/firstHalf`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerIds: [GK_ID, GK_ID] }),
      },
      { userId: USER_ID },
    );
    expect(dupRes.status).toBe(400);

    const wrongHalfRes = await gameLineupsRoutes.request(
      `/${GAME_ID}/secondHalf`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerIds: [GK_ID, WING_ID] }),
      },
      { userId: USER_ID },
    );
    expect(wrongHalfRes.status).toBe(409);

    const firstPut = await gameLineupsRoutes.request(
      `/${GAME_ID}/firstHalf`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerIds: [GK_ID, WING_ID] }),
      },
      { userId: USER_ID },
    );
    expect(firstPut.status).toBe(200);
    expect(await firstPut.json()).toEqual({
      gameId: GAME_ID,
      half: "firstHalf",
      playerIds: [GK_ID, WING_ID],
    });

    // Replace first-half starters atomically.
    const secondPut = await gameLineupsRoutes.request(
      `/${GAME_ID}/firstHalf`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerIds: [GK_ID, PIVOT_ID] }),
      },
      { userId: USER_ID },
    );
    expect(secondPut.status).toBe(200);

    const listRes = await gameLineupsRoutes.request(
      "/",
      { method: "GET" },
      { userId: USER_ID },
    );
    expect(listRes.status).toBe(200);
    expect(await listRes.json()).toEqual([
      { gameId: GAME_ID, half: "firstHalf", playerIds: [GK_ID, PIVOT_ID] },
    ]);

    // Once first half starts, first-half lineup is locked.
    await db
      .update(schema.games)
      .set({ clockPhase: "firstHalf" })
      .where(eq(schema.games.clientId, GAME_ID));

    const lockedRes = await gameLineupsRoutes.request(
      `/${GAME_ID}/firstHalf`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerIds: [GK_ID] }),
      },
      { userId: USER_ID },
    );
    expect(lockedRes.status).toBe(409);
  });
});
