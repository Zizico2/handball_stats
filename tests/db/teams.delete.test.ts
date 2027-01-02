import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as schema from "@/db/schema";
import { testClientId } from "@/testing/clientId";
import { getTestDb, resetAppTables } from "./db";

vi.mock("server-only", () => ({}));

vi.mock("@/server/db", () => ({
  getDb: async () => getTestDb(),
}));

const { teamsRoutes } = await import("@/server/api/routes/collections/teams");

const USER_ID = "user-deleting-teams";
const OTHER_USER_ID = "other-user";
const teamInternalIds = new Map<string, number>();

function teamKey(userId: string, teamId: number) {
  return `${userId}:${teamId}`;
}

async function seedTeam(userId: string, teamId: number) {
  const db = getTestDb();
  const [team] = await db
    .insert(schema.teams)
    .values({
      userId,
      clientId: testClientId(teamId),
      name: `${userId} team ${teamId}`,
    })
    .returning();
  teamInternalIds.set(teamKey(userId, teamId), team.id);
  const [alex, sam] = await db
    .insert(schema.teamPlayers)
    .values([
      {
        userId,
        clientId: testClientId(teamId * 10 + 1),
        teamId: team.id,
        name: "Alex",
        number: 7,
      },
      {
        userId,
        clientId: testClientId(teamId * 10 + 2),
        teamId: team.id,
        name: "Sam",
        number: 8,
      },
    ])
    .returning();
  await db.insert(schema.quickSubPairs).values({
    userId,
    clientId: testClientId(teamId * 10 + 1),
    teamId: team.id,
    playerAId: alex.id,
    playerBId: sam.id,
  });
}

async function seedGame(userId: string, teamId: number, gameId: number) {
  const homeTeamId = teamInternalIds.get(teamKey(userId, teamId));
  if (homeTeamId === undefined) throw new Error("Team must be seeded first");
  await getTestDb()
    .insert(schema.games)
    .values({
      userId,
      clientId: testClientId(gameId),
      homeTeamId,
      createdAt: "2026-07-21T00:00:00.000Z",
    });
}

function deleteRequest(ids: number[], userId = USER_ID) {
  return teamsRoutes.request(
    "/",
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ids.map(testClientId)),
    },
    { userId },
  );
}

async function appTableSnapshot() {
  const db = getTestDb();
  return Promise.all([
    db.select().from(schema.teams),
    db.select().from(schema.teamPlayers),
    db.select().from(schema.quickSubPairs),
    db.select().from(schema.games),
    db.select().from(schema.gamePlayers),
    db.select().from(schema.activeGame),
    db.select().from(schema.gameEvents),
    db.select().from(schema.gameLineups),
  ]);
}

describe("teams DELETE API (libSQL)", () => {
  beforeEach(async () => {
    await resetAppTables();
    teamInternalIds.clear();
  });

  test("atomically deletes a free team and its setup", async () => {
    await seedTeam(USER_ID, 1);

    const response = await deleteRequest([1]);

    expect(response.status).toBe(204);
    const db = getTestDb();
    expect(
      await db
        .select()
        .from(schema.teams)
        .where(eq(schema.teams.userId, USER_ID)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(schema.teamPlayers)
        .where(eq(schema.teamPlayers.userId, USER_ID)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(schema.quickSubPairs)
        .where(eq(schema.quickSubPairs.userId, USER_ID)),
    ).toHaveLength(0);
  });

  test("a game with zero events blocks deletion and preserves every table", async () => {
    await seedTeam(USER_ID, 1);
    await seedGame(USER_ID, 1, 10);
    const before = await appTableSnapshot();

    const response = await deleteRequest([1]);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      code: "TEAM_HAS_GAMES",
      teamIds: [testClientId(1)],
    });
    expect(await appTableSnapshot()).toEqual(before);
  });

  test("a mixed request with a historical team blocks every deletion", async () => {
    await seedTeam(USER_ID, 1);
    await seedTeam(USER_ID, 2);
    await seedTeam(USER_ID, 3);
    await seedGame(USER_ID, 1, 10);
    await seedGame(USER_ID, 3, 11);
    const before = await appTableSnapshot();

    const response = await deleteRequest([3, 2, 1, 3]);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      code: "TEAM_HAS_GAMES",
      teamIds: [testClientId(1), testClientId(3)],
    });
    expect(await appTableSnapshot()).toEqual(before);
  });

  test("another tenant's game does not block deletion", async () => {
    await seedTeam(USER_ID, 1);
    await seedTeam(OTHER_USER_ID, 1);
    await seedGame(OTHER_USER_ID, 1, 10);

    const response = await deleteRequest([1]);

    expect(response.status).toBe(204);
    const db = getTestDb();
    expect(
      await db
        .select()
        .from(schema.teams)
        .where(eq(schema.teams.userId, USER_ID)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(schema.teams)
        .where(eq(schema.teams.userId, OTHER_USER_ID)),
    ).toHaveLength(1);
    expect(
      await db
        .select()
        .from(schema.games)
        .where(eq(schema.games.userId, OTHER_USER_ID)),
    ).toHaveLength(1);
    expect(
      await db
        .select()
        .from(schema.teamPlayers)
        .where(eq(schema.teamPlayers.userId, OTHER_USER_ID)),
    ).toHaveLength(2);
    expect(
      await db
        .select()
        .from(schema.quickSubPairs)
        .where(eq(schema.quickSubPairs.userId, OTHER_USER_ID)),
    ).toHaveLength(1);
  });

  test("empty and nonexistent IDs are idempotent", async () => {
    await seedTeam(USER_ID, 1);
    const before = await appTableSnapshot();

    const emptyResponse = await deleteRequest([]);
    const missingResponse = await deleteRequest([999, 999]);

    expect(emptyResponse.status).toBe(204);
    expect(missingResponse.status).toBe(204);
    expect(await appTableSnapshot()).toEqual(before);
  });
});
test("the database rejects orphaned players", async () => {
  const db = getTestDb();
  await expect(
    db.$client.execute(
      "INSERT INTO team_players (client_id,user_id,team_id,name,number) VALUES ('missing','orphan',-1,'No team',1)",
    ),
  ).rejects.toThrow(/foreign key/i);
});
