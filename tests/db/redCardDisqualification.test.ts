import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ClientId } from "@/datamodel";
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
const { gameLineupsRoutes } = await import(
  "@/server/api/routes/collections/gameLineups"
);

const USER_ID = "red-card-user";
const OTHER_USER_ID = "other-red-card-user";

const P4 = testClientId(1004);
const P7 = testClientId(1007);
const P9 = testClientId(1009);

function post(body: unknown, userId = USER_ID) {
  return gameEventsRoutes.request(
    "/",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { userId },
  );
}

function putLineup(
  gameId: ClientId,
  half: "firstHalf" | "secondHalf",
  playerIds: ClientId[],
  userId = USER_ID,
) {
  return gameLineupsRoutes.request(
    `/${gameId}/${half}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerIds }),
    },
    { userId },
  );
}

function remove(ids: ClientId[], userId = USER_ID) {
  return gameEventsRoutes.request(
    "/",
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ids),
    },
    { userId },
  );
}

async function seedActiveGame(
  gameClientId: ClientId,
  options: {
    userId?: string;
    teamClientId?: ClientId;
    clockPhase?: "notStarted" | "firstHalf" | "halftime" | "secondHalf";
  } = {},
) {
  const userId = options.userId ?? USER_ID;
  const teamClientId = options.teamClientId ?? testClientId(1);
  const clockPhase = options.clockPhase ?? "firstHalf";
  const db = getTestDb();
  const [team] = await db
    .insert(schema.teams)
    .values({ userId, clientId: teamClientId, name: "Home" })
    .returning();
  const players = await db
    .insert(schema.teamPlayers)
    .values([
      { userId, clientId: P4, teamId: team.id, name: "Dana", number: 4 },
      { userId, clientId: P7, teamId: team.id, name: "Alex", number: 7 },
      { userId, clientId: P9, teamId: team.id, name: "Casey", number: 9 },
    ])
    .returning();
  const [game] = await db
    .insert(schema.games)
    .values({
      userId,
      clientId: gameClientId,
      homeTeamId: team.id,
      createdAt: "2026-08-01T00:00:00.000Z",
      clockPhase,
      clockAccumulatedMs: 60_000,
      clockRunningSinceMs:
        clockPhase === "firstHalf" || clockPhase === "secondHalf"
          ? Date.now() - 10_000
          : null,
    })
    .returning();
  await db.insert(schema.gamePlayers).values(
    players.map((player) => ({
      userId,
      gameId: game.id,
      teamPlayerId: player.id,
      name: player.name,
      number: player.number,
    })),
  );
  return { team, players, game };
}

describe("POST /api/collections/game-events red-card disqualification", () => {
  beforeEach(resetAppTables);

  test("rejects goals, substitutions, suspensions, repeat red cards, and second-half lineups for a red-carded player with 409", async () => {
    const gameId = testClientId(10);
    await seedActiveGame(gameId);

    const redCardId = testClientId(100);
    const redCardResponse = await post([
      {
        id: redCardId,
        sequence: null,
        playerId: P4,
        gameId,
        elapsedSeconds: 15,
        half: "firstHalf",
        eventType: "redCard",
      },
    ]);
    expect(redCardResponse.status).toBe(200);

    const goalResponse = await post([
      {
        id: testClientId(101),
        sequence: null,
        playerId: P4,
        gameId,
        elapsedSeconds: 20,
        half: "firstHalf",
        eventType: "shot",
        event: {
          outcome: "goal",
          situation: "openPlay",
          zone: "9m",
          aim: null,
        },
      },
    ]);
    expect(goalResponse.status).toBe(409);
    expect(await goalResponse.text()).toContain("Player #4 is disqualified");

    const subOutResponse = await post([
      {
        id: testClientId(102),
        sequence: null,
        playerId: P4,
        gameId,
        elapsedSeconds: 21,
        half: "firstHalf",
        eventType: "substitution",
        event: { playerInId: P9 },
      },
    ]);
    expect(subOutResponse.status).toBe(409);

    const subInResponse = await post([
      {
        id: testClientId(103),
        sequence: null,
        playerId: P9,
        gameId,
        elapsedSeconds: 22,
        half: "firstHalf",
        eventType: "substitution",
        event: { playerInId: P4 },
      },
    ]);
    expect(subInResponse.status).toBe(409);

    const servedByResponse = await post([
      {
        id: testClientId(104),
        sequence: null,
        playerId: P7,
        gameId,
        elapsedSeconds: 23,
        half: "firstHalf",
        eventType: "twoMinuteSuspension",
        event: { servedById: P4 },
      },
    ]);
    expect(servedByResponse.status).toBe(409);

    const secondRedCardResponse = await post([
      {
        id: testClientId(105),
        sequence: null,
        playerId: P4,
        gameId,
        elapsedSeconds: 24,
        half: "firstHalf",
        eventType: "redCard",
      },
    ]);
    expect(secondRedCardResponse.status).toBe(409);

    await getTestDb()
      .update(schema.games)
      .set({ clockPhase: "halftime", clockRunningSinceMs: null })
      .where(eq(schema.games.clientId, gameId));

    const secondHalfStarterResponse = await putLineup(gameId, "secondHalf", [
      P4,
    ]);
    expect(secondHalfStarterResponse.status).toBe(409);

    const eligibleStarterResponse = await putLineup(gameId, "secondHalf", [P7]);
    expect(eligibleStarterResponse.status).toBe(200);
    expect(await eligibleStarterResponse.json()).toEqual({
      gameId,
      half: "secondHalf",
      playerIds: [P7],
    });
  });

  test("rejects subsequent events for a player red-carded earlier in the same request batch", async () => {
    const gameId = testClientId(20);
    await seedActiveGame(gameId, { teamClientId: testClientId(2) });

    const response = await post([
      {
        id: testClientId(201),
        sequence: null,
        playerId: P4,
        gameId,
        elapsedSeconds: 15,
        half: "firstHalf",
        eventType: "redCard",
      },
      {
        id: testClientId(202),
        sequence: null,
        playerId: P4,
        gameId,
        elapsedSeconds: 16,
        half: "firstHalf",
        eventType: "shot",
        event: {
          outcome: "goal",
          situation: "openPlay",
          zone: "6m",
          aim: null,
        },
      },
    ]);

    expect(response.status).toBe(409);
    const rows = await getTestDb().select().from(schema.gameEvents);
    expect(rows).toHaveLength(0);
  });

  test("allows twoMinuteSuspensionEnded for an offender who was subsequently red-carded", async () => {
    const gameId = testClientId(30);
    const suspensionId = testClientId(301);
    await seedActiveGame(gameId, { teamClientId: testClientId(3) });

    const startSuspension = await post([
      {
        id: suspensionId,
        sequence: null,
        playerId: P4,
        gameId,
        elapsedSeconds: 10,
        half: "firstHalf",
        eventType: "twoMinuteSuspension",
        event: { servedById: P4 },
      },
    ]);
    expect(startSuspension.status).toBe(200);

    const redCard = await post([
      {
        id: testClientId(302),
        sequence: null,
        playerId: P4,
        gameId,
        elapsedSeconds: 15,
        half: "firstHalf",
        eventType: "redCard",
      },
    ]);
    expect(redCard.status).toBe(200);

    const endSuspension = await post([
      {
        id: testClientId(303),
        sequence: null,
        playerId: P4,
        gameId,
        elapsedSeconds: 25,
        half: "firstHalf",
        eventType: "twoMinuteSuspensionEnded",
        event: { suspensionId },
      },
    ]);
    expect(endSuspension.status).toBe(200);
  });

  test("restores eligibility after deleting the redCard event and scopes disqualification by user and game", async () => {
    const gameOneId = testClientId(40);
    const gameTwoId = testClientId(41);
    const otherUserGameId = testClientId(42);
    const redCardId = testClientId(401);

    const { team, players } = await seedActiveGame(gameOneId, {
      teamClientId: testClientId(4),
    });
    const db = getTestDb();
    const [gameTwo] = await db
      .insert(schema.games)
      .values({
        userId: USER_ID,
        clientId: gameTwoId,
        homeTeamId: team.id,
        createdAt: "2026-08-01T01:00:00.000Z",
        clockPhase: "firstHalf",
        clockAccumulatedMs: 60_000,
        clockRunningSinceMs: Date.now() - 10_000,
      })
      .returning();
    await db.insert(schema.gamePlayers).values(
      players.map((player) => ({
        userId: USER_ID,
        gameId: gameTwo.id,
        teamPlayerId: player.id,
        name: player.name,
        number: player.number,
      })),
    );
    await seedActiveGame(otherUserGameId, {
      userId: OTHER_USER_ID,
      teamClientId: testClientId(5),
    });

    expect(
      (
        await post([
          {
            id: redCardId,
            sequence: null,
            playerId: P4,
            gameId: gameOneId,
            elapsedSeconds: 15,
            half: "firstHalf",
            eventType: "redCard",
          },
        ])
      ).status,
    ).toBe(200);

    // Same player #4 is still eligible in another game and for another user.
    expect(
      (
        await post([
          {
            id: testClientId(402),
            sequence: null,
            playerId: P4,
            gameId: gameTwoId,
            elapsedSeconds: 15,
            half: "firstHalf",
            eventType: "shot",
            event: {
              outcome: "goal",
              situation: "openPlay",
              zone: "9m",
              aim: null,
            },
          },
        ])
      ).status,
    ).toBe(200);

    expect(
      (
        await post(
          [
            {
              id: testClientId(403),
              sequence: null,
              playerId: P4,
              gameId: otherUserGameId,
              elapsedSeconds: 15,
              half: "firstHalf",
              eventType: "shot",
              event: {
                outcome: "goal",
                situation: "openPlay",
                zone: "9m",
                aim: null,
              },
            },
          ],
          OTHER_USER_ID,
        )
      ).status,
    ).toBe(200);

    // Undoing/deleting the redCard restores eligibility in gameOne.
    expect((await remove([redCardId])).status).toBe(204);

    const goalAfterUndo = await post([
      {
        id: testClientId(404),
        sequence: null,
        playerId: P4,
        gameId: gameOneId,
        elapsedSeconds: 20,
        half: "firstHalf",
        eventType: "shot",
        event: {
          outcome: "goal",
          situation: "openPlay",
          zone: "9m",
          aim: null,
        },
      },
    ]);
    expect(goalAfterUndo.status).toBe(200);
  });
});
