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

const USER_ID = "user-player-events-delete";
const EVENT_ID = testClientId(50);

async function seedEvent() {
  const db = getTestDb();
  const [team] = await db
    .insert(schema.teams)
    .values({ userId: USER_ID, clientId: testClientId(1), name: "Home" })
    .returning();
  const [player] = await db
    .insert(schema.teamPlayers)
    .values({
      userId: USER_ID,
      clientId: testClientId(11),
      teamId: team.id,
      name: "Alex",
      number: 7,
    })
    .returning();
  const [game] = await db
    .insert(schema.games)
    .values({
      userId: USER_ID,
      clientId: testClientId(10),
      homeTeamId: team.id,
      createdAt: "2026-01-02T00:00:00.000Z",
    })
    .returning();
  await db.insert(schema.playerEvents).values({
    userId: USER_ID,
    clientId: EVENT_ID,
    playerId: player.id,
    gameId: game.id,
    ellapsedSeconds: 15,
    eventType: "lostBall",
    eventGroup: "attack",
    half: "firstHalf",
  });
}

function deleteEvents(ids: string[]) {
  return playerEventsRoutes.request(
    "/",
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ids),
    },
    { userId: USER_ID },
  );
}

describe("player-events DELETE API (libSQL)", () => {
  beforeEach(async () => {
    await resetAppTables();
    await seedEvent();
  });

  test("undo cannot make the reconciled score negative", async () => {
    const db = getTestDb();
    const [event] = await db
      .update(schema.playerEvents)
      .set({
        eventType: "shot",
        shotDirection: "OnTarget",
        shotPosition: "9m+",
        shotGoal: true,
      })
      .where(eq(schema.playerEvents.userId, USER_ID))
      .returning();
    const adjustment = {
      userId: USER_ID,
      gameId: event.gameId,
      eventType: "scoreAdjustment",
      team: "us",
      half: "firstHalf",
      ellapsedSeconds: 16,
    } as const;
    await db
      .insert(schema.matchEvents)
      .values({ ...adjustment, clientId: testClientId(99), scoreDelta: -1 });
    expect((await deleteEvents([EVENT_ID])).status).toBe(409);
    await db
      .insert(schema.matchEvents)
      .values({ ...adjustment, clientId: testClientId(100), scoreDelta: 1 });
    expect((await deleteEvents([EVENT_ID])).status).toBe(204);
  });
  test("deletes an existing event and returns 409 if already removed", async () => {
    const first = await deleteEvents([EVENT_ID]);
    expect(first.status).toBe(204);
    expect(
      await getTestDb()
        .select()
        .from(schema.playerEvents)
        .where(eq(schema.playerEvents.userId, USER_ID)),
    ).toHaveLength(0);

    const second = await deleteEvents([EVENT_ID]);
    expect(second.status).toBe(409);
    expect(await second.text()).toContain("already removed");
  });
});
