import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as schema from "@/db/schema";
import { testClientId } from "@/testing/clientId";
import { getTestDb, resetAppTables } from "./db";

vi.mock("server-only", () => ({}));

vi.mock("@/server/db", () => ({
  getDb: async () => getTestDb(),
}));

const { activeGameRoutes } = await import(
  "@/server/api/routes/collections/activeGame"
);

const USER_ID = "user-ending-match";
const OTHER_USER_ID = "other-user";
const gameInternalIds = new Map<string, number>();

function gameKey(userId: string, gameId: number) {
  return `${userId}:${gameId}`;
}

async function seedMatch(
  userId: string,
  {
    isActive,
    gameId,
    teamId,
  }: { isActive: boolean; gameId: number; teamId: number },
) {
  const db = getTestDb();
  const [team] = await db
    .insert(schema.teams)
    .values({
      userId,
      clientId: testClientId(teamId),
      name: `${userId} team ${teamId}`,
    })
    .returning();
  const [player] = await db
    .insert(schema.teamPlayers)
    .values({
      userId,
      clientId: testClientId(teamId + 1),
      teamId: team.id,
      name: "Alex",
      number: 7,
    })
    .returning();
  const [game] = await db
    .insert(schema.games)
    .values({
      userId,
      clientId: testClientId(gameId),
      homeTeamId: team.id,
      createdAt: "2026-01-02T00:00:00.000Z",
    })
    .returning();
  gameInternalIds.set(gameKey(userId, gameId), game.id);
  await db.insert(schema.gamePlayers).values({
    userId,
    gameId: game.id,
    teamPlayerId: player.id,
    name: player.name,
    number: player.number,
  });
  await db.insert(schema.playerEvents).values({
    userId,
    clientId: testClientId(gameId),
    playerId: player.id,
    gameId: game.id,
    ellapsedSeconds: 5,
    eventType: "startingPlayer",
    eventGroup: "substitution",
    half: "firstHalf",
  });
  if (isActive) {
    await db.insert(schema.activeGame).values({
      userId,
      gameId: game.id,
      homeTeamId: team.id,
    });
  }
}

function deleteRequest(ids: number[]) {
  return activeGameRoutes.request(
    "/",
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ids),
    },
    { userId: USER_ID },
  );
}

describe("active-game DELETE API (libSQL)", () => {
  beforeEach(async () => {
    await resetAppTables();
    gameInternalIds.clear();
    await seedMatch(USER_ID, { isActive: true, gameId: 10, teamId: 100 });
    await seedMatch(USER_ID, { isActive: false, gameId: 20, teamId: 200 });
    await seedMatch(OTHER_USER_ID, {
      isActive: true,
      gameId: 10,
      teamId: 100,
    });
  });

  test("removes the active marker", async () => {
    const response = await deleteRequest([1]);

    expect(response.status).toBe(204);
    expect(
      await getTestDb()
        .select()
        .from(schema.activeGame)
        .where(eq(schema.activeGame.userId, USER_ID)),
    ).toHaveLength(0);
  });

  test("preserves other users' active matches", async () => {
    await deleteRequest([1]);

    expect(
      await getTestDb()
        .select()
        .from(schema.activeGame)
        .where(eq(schema.activeGame.userId, OTHER_USER_ID)),
    ).toHaveLength(1);
  });

  test("retains the completed game's record and player events", async () => {
    await deleteRequest([1]);
    const internalGameId = gameInternalIds.get(gameKey(USER_ID, 10));
    if (internalGameId === undefined)
      throw new Error("Seeded game was not found");

    expect(
      await getTestDb()
        .select()
        .from(schema.games)
        .where(
          and(
            eq(schema.games.userId, USER_ID),
            eq(schema.games.clientId, testClientId(10)),
          ),
        ),
    ).toHaveLength(1);
    expect(
      await getTestDb()
        .select()
        .from(schema.playerEvents)
        .where(
          and(
            eq(schema.playerEvents.userId, USER_ID),
            eq(schema.playerEvents.gameId, internalGameId),
          ),
        ),
    ).toHaveLength(1);
  });

  test("empty IDs return 204 without changing stored rows", async () => {
    const db = getTestDb();
    const before = await Promise.all([
      db.select().from(schema.activeGame),
      db.select().from(schema.games),
      db.select().from(schema.playerEvents),
    ]);

    const response = await deleteRequest([]);

    expect(response.status).toBe(204);
    const after = await Promise.all([
      db.select().from(schema.activeGame),
      db.select().from(schema.games),
      db.select().from(schema.playerEvents),
    ]);
    expect(after).toEqual(before);
  });
});
