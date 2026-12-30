import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as schema from "@/db/schema";
import { testClientId } from "@/testing/clientId";
import { getTestDb, resetAppTables } from "./db";

vi.mock("server-only", () => ({}));

vi.mock("@/server/db", () => ({
  getDb: async () => getTestDb(),
}));

const { quickSubPairsRoutes } = await import(
  "@/server/api/routes/collections/quickSubPairs"
);
const { teamPlayersRoutes } = await import(
  "@/server/api/routes/collections/teamPlayers"
);

const USER_ID = "quick-sub-user";
const OTHER_USER_ID = "other-quick-sub-user";
const teamInternalIds = new Map<string, number>();
const playerInternalIds = new Map<string, number>();

const teamKey = (userId: string, teamId: number) => `${userId}:${teamId}`;
const playerKey = (userId: string, playerId: number) => `${userId}:${playerId}`;

async function seedTeam(userId: string, teamId: number, name: string) {
  const [team] = await getTestDb()
    .insert(schema.teams)
    .values({ userId, clientId: testClientId(teamId), name })
    .returning();
  teamInternalIds.set(teamKey(userId, teamId), team.id);
}

async function seedPlayer({
  userId = USER_ID,
  id,
  teamId,
  number,
}: {
  userId?: string;
  id: number;
  teamId: number;
  number: number;
}) {
  const internalTeamId = teamInternalIds.get(teamKey(userId, teamId));
  if (internalTeamId === undefined)
    throw new Error("Team must be seeded first");
  const [player] = await getTestDb()
    .insert(schema.teamPlayers)
    .values({
      userId,
      clientId: testClientId(id),
      teamId: internalTeamId,
      name: `Player ${number}`,
      number,
    })
    .returning();
  playerInternalIds.set(playerKey(userId, id), player.id);
}

async function seedPair({
  userId = USER_ID,
  id,
  teamId,
  playerAId,
  playerBId,
}: {
  userId?: string;
  id: number;
  teamId: number;
  playerAId: number;
  playerBId: number;
}) {
  const internalTeamId = teamInternalIds.get(teamKey(userId, teamId));
  const internalA = playerInternalIds.get(playerKey(userId, playerAId));
  const internalB = playerInternalIds.get(playerKey(userId, playerBId));
  if (
    internalTeamId === undefined ||
    internalA === undefined ||
    internalB === undefined
  ) {
    throw new Error("Team and players must be seeded first");
  }
  await getTestDb()
    .insert(schema.quickSubPairs)
    .values({
      userId,
      clientId: testClientId(id),
      teamId: internalTeamId,
      playerAId: internalA,
      playerBId: internalB,
    });
}

function createPairsRequest(
  items: Array<{
    id: number;
    teamId: number;
    playerAId: number;
    playerBId: number;
  }>,
) {
  return quickSubPairsRoutes.request(
    "/",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        items.map((item) => ({
          id: testClientId(item.id),
          teamId: testClientId(item.teamId),
          playerAId: testClientId(item.playerAId),
          playerBId: testClientId(item.playerBId),
        })),
      ),
    },
    { userId: USER_ID },
  );
}

function deletePlayersRequest(ids: number[]) {
  return teamPlayersRoutes.request(
    "/",
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ids.map(testClientId)),
    },
    { userId: USER_ID },
  );
}

async function pairsForUser(userId: string) {
  return getTestDb()
    .select()
    .from(schema.quickSubPairs)
    .where(eq(schema.quickSubPairs.userId, userId));
}

describe("quick-sub pair integrity API (libSQL)", () => {
  beforeEach(async () => {
    await resetAppTables();
    teamInternalIds.clear();
    playerInternalIds.clear();
    await seedTeam(USER_ID, 10, "Home");
    await seedTeam(USER_ID, 20, "Reserves");
    await seedTeam(OTHER_USER_ID, 10, "Other home");

    await seedPlayer({ id: 1, teamId: 10, number: 7 });
    await seedPlayer({ id: 2, teamId: 10, number: 9 });
    await seedPlayer({ id: 5, teamId: 10, number: 15 });
    await seedPlayer({ id: 3, teamId: 20, number: 11 });
    await seedPlayer({ id: 4, teamId: 20, number: 7 });
    await seedPlayer({
      userId: OTHER_USER_ID,
      id: 1,
      teamId: 10,
      number: 12,
    });
    await seedPlayer({
      userId: OTHER_USER_ID,
      id: 2,
      teamId: 10,
      number: 7,
    });
  });

  test("POST accepts a pair whose players are rostered on its team and stores stable player IDs", async () => {
    const response = await createPairsRequest([
      { id: 1, teamId: 10, playerAId: 1, playerBId: 2 },
    ]);

    expect(response.status).toBe(200);
    const created = (await response.json()) as Array<{
      playerAId: string;
      playerBId: string;
    }>;
    expect(created).toHaveLength(1);
    expect(created[0]?.playerAId).toBe(testClientId(1));
    expect(created[0]?.playerBId).toBe(testClientId(2));
    expect(await pairsForUser(USER_ID)).toHaveLength(1);
  });

  test.each([
    ["missing player", 1, 99],
    ["player on another team", 1, 3],
    ["same player twice", 1, 1],
  ])("POST rejects a pair with a %s", async (_case, playerAId, playerBId) => {
    const response = await createPairsRequest([
      { id: 1, teamId: 10, playerAId, playerBId },
    ]);

    expect(response.status).toBe(400);
    expect(await pairsForUser(USER_ID)).toHaveLength(0);
  });

  test("POST rejects a mixed batch without inserting the valid pair", async () => {
    const response = await createPairsRequest([
      { id: 1, teamId: 10, playerAId: 1, playerBId: 2 },
      { id: 2, teamId: 10, playerAId: 1, playerBId: 99 },
    ]);

    expect(response.status).toBe(400);
    expect(await pairsForUser(USER_ID)).toHaveLength(0);
  });

  test("DELETE player soft-deletes player, removes referenced pairs, and preserves other scopes", async () => {
    await seedPair({ id: 1, teamId: 10, playerAId: 2, playerBId: 1 });
    await seedPair({ id: 2, teamId: 10, playerAId: 2, playerBId: 5 });
    await seedPair({ id: 3, teamId: 20, playerAId: 4, playerBId: 3 });
    await seedPair({ id: 4, teamId: 10, playerAId: 1, playerBId: 5 });
    await seedPair({
      userId: OTHER_USER_ID,
      id: 1,
      teamId: 10,
      playerAId: 1,
      playerBId: 2,
    });

    const response = await deletePlayersRequest([1]);

    expect(response.status).toBe(204);
    const archivedRows = await getTestDb()
      .select()
      .from(schema.teamPlayers)
      .where(
        and(
          eq(schema.teamPlayers.userId, USER_ID),
          eq(schema.teamPlayers.clientId, testClientId(1)),
        ),
      );
    expect(archivedRows).toHaveLength(1);
    expect(archivedRows[0]?.archivedAt).not.toBeNull();

    const activePlayersResponse = await teamPlayersRoutes.request(
      "/",
      { method: "GET" },
      { userId: USER_ID },
    );
    expect(activePlayersResponse.status).toBe(200);
    const activePlayers = (await activePlayersResponse.json()) as Array<{
      id: string;
    }>;
    expect(activePlayers.map((player) => player.id)).not.toContain(
      testClientId(1),
    );

    expect(
      (await pairsForUser(USER_ID)).map((pair) => pair.clientId).sort(),
    ).toEqual([testClientId(2), testClientId(3)]);
    expect(await pairsForUser(OTHER_USER_ID)).toHaveLength(1);
    const otherUserRows = await getTestDb()
      .select()
      .from(schema.teamPlayers)
      .where(
        and(
          eq(schema.teamPlayers.userId, OTHER_USER_ID),
          eq(schema.teamPlayers.clientId, testClientId(1)),
        ),
      );
    expect(otherUserRows).toHaveLength(1);
    expect(otherUserRows[0]?.archivedAt).toBeNull();
  });
});
