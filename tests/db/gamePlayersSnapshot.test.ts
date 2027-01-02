import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as schema from "@/db/schema";
import { resetE2eUserData } from "@/server/resetE2eUserData";
import { StartGameRosterTooSmallError, startGame } from "@/server/startGame";
import { testClientId } from "@/testing/clientId";
import { getTestDb, resetAppTables } from "./db";

let currentUserId: string | null = "user-snapshot";

vi.mock("server-only", () => ({}));

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: currentUserId }),
}));

vi.mock("@/server/db", () => ({
  getDb: async () => getTestDb(),
}));

const {
  getPastGameLog,
  getPastGamePlayerEventsCsv,
  PLAYER_EVENTS_CSV_COLUMN_KEYS,
} = await import("@/server/gameHistory");
const { gamePlayersRoutes } = await import(
  "@/server/api/routes/collections/gamePlayers"
);
const { playerEventsRoutes } = await import(
  "@/server/api/routes/collections/playerEvents"
);
const { teamPlayersRoutes } = await import(
  "@/server/api/routes/collections/teamPlayers"
);

const USER_ID = "user-snapshot";
const OTHER_USER_ID = "other-user-snapshot";
const TEAM_ID = testClientId(1);
const OTHER_TEAM_ID = testClientId(2);
const GAME_ID = testClientId(10);
const MADALENA_ID = testClientId(21);
const INES_ID = testClientId(22);
const SOFIA_ID = testClientId(25);

async function seedHomeTeamWithRoster() {
  const db = getTestDb();
  const [team] = await db
    .insert(schema.teams)
    .values({ userId: USER_ID, clientId: TEAM_ID, name: "Snapshot Home" })
    .returning();
  const insertedPlayers = await db
    .insert(schema.teamPlayers)
    .values([
      {
        userId: USER_ID,
        clientId: MADALENA_ID,
        teamId: team.id,
        name: "Madalena",
        number: 7,
      },
      {
        userId: USER_ID,
        clientId: INES_ID,
        teamId: team.id,
        name: "Ines",
        number: 12,
      },
    ])
    .returning();

  // Seed another team and another user to confirm snapshot isolation.
  const [otherTeam] = await db
    .insert(schema.teams)
    .values({ userId: USER_ID, clientId: OTHER_TEAM_ID, name: "Other Team" })
    .returning();
  await db.insert(schema.teamPlayers).values({
    userId: USER_ID,
    clientId: testClientId(23),
    teamId: otherTeam.id,
    name: "Wrong Team Player",
    number: 99,
  });

  const [otherUserTeam] = await db
    .insert(schema.teams)
    .values({
      userId: OTHER_USER_ID,
      clientId: TEAM_ID,
      name: "Other User Team",
    })
    .returning();
  await db.insert(schema.teamPlayers).values({
    userId: OTHER_USER_ID,
    clientId: testClientId(24),
    teamId: otherUserTeam.id,
    name: "Other User Player",
    number: 7,
  });

  return { team, otherUserTeam, insertedPlayers };
}

describe("match-day roster snapshot & stable player IDs (libSQL)", () => {
  beforeEach(async () => {
    currentUserId = USER_ID;
    await resetAppTables();
  });

  function request(
    path: string,
    method: string,
    body: unknown,
    userId = USER_ID,
  ) {
    return teamPlayersRoutes.request(
      path,
      {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      { userId },
    );
  }
  test("only one simultaneous import can claim a free shirt", async () => {
    await seedHomeTeamWithRoster();
    const results = await Promise.all(
      [31, 32].map((n) =>
        request("/", "POST", [
          { id: testClientId(n), name: "Alex", number: 3, teamId: TEAM_ID },
        ]),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  test("edits preserve pair identity and leave the match roster unchanged", async () => {
    const db = getTestDb();
    const { team, insertedPlayers } = await seedHomeTeamWithRoster();
    await db.insert(schema.quickSubPairs).values({
      teamId: team.id,
      clientId: testClientId(52),
      userId: USER_ID,
      playerAId: insertedPlayers[0].id,
      playerBId: insertedPlayers[1].id,
    });
    await startGame(db, USER_ID, {
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-04-01T18:00:00.000Z",
    });
    const url = `/${MADALENA_ID}`;
    expect(
      (await request(url, "PATCH", { number: 9 }, OTHER_USER_ID)).status,
    ).toBe(404);
    expect((await request(url, "PATCH", { number: 12 })).status).toBe(409);
    expect((await request(url, "PATCH", { name: "  " })).status).toBe(400);
    expect(
      (await request(url, "PATCH", { number: 9, name: "Mada" })).status,
    ).toBe(204);
    const pair = await db
      .select()
      .from(schema.quickSubPairs)
      .where(eq(schema.quickSubPairs.userId, USER_ID))
      .get();
    expect(pair?.playerAId).toBe(insertedPlayers[0].id);
    const snapshot = await db
      .select()
      .from(schema.gamePlayers)
      .where(
        and(
          eq(schema.gamePlayers.userId, USER_ID),
          eq(schema.gamePlayers.teamPlayerId, insertedPlayers[0].id),
        ),
      )
      .get();
    expect(snapshot).toMatchObject({ name: "Madalena", number: 7 });
  });
  test("rejects a conflicting batch atomically and restores only the owner's player under a free number", async () => {
    await seedHomeTeamWithRoster();
    const player = { teamId: TEAM_ID, id: SOFIA_ID, name: "Sofia", number: 9 };
    expect(
      (
        await request("/", "POST", [
          player,
          { ...player, id: testClientId(54) },
        ])
      ).status,
    ).toBe(409);
    expect(
      (
        await request("/", "POST", [
          player,
          { ...player, id: testClientId(55), number: 12 },
        ])
      ).status,
    ).toBe(409);
    expect((await request("/", "DELETE", [MADALENA_ID])).status).toBe(204);
    expect(
      (await request("/", "POST", [{ ...player, number: 7 }])).status,
    ).toBe(200);
    const url = `/${MADALENA_ID}/restore`;
    expect((await request(url, "POST", {}, OTHER_USER_ID)).status).toBe(404);
    expect((await request(url, "POST", {})).status).toBe(409);
    expect((await request(url, "POST", { number: 9 })).status).toBe(204);
    const active = await teamPlayersRoutes.request(
      "/",
      {},
      { userId: USER_ID },
    );
    expect(await active.json()).toContainEqual({
      id: MADALENA_ID,
      teamId: TEAM_ID,
      name: "Madalena",
      number: 9,
      isGoalkeeper: false,
    });
  });

  test("startGame atomically snapshots only active home team players with stable internal FK", async () => {
    const db = getTestDb();
    const { team, insertedPlayers } = await seedHomeTeamWithRoster();

    // Add an archived player that should NOT be included in the match snapshot.
    await db.insert(schema.teamPlayers).values({
      userId: USER_ID,
      clientId: testClientId(29),
      teamId: team.id,
      name: "Archived Player",
      number: 3,
      archivedAt: "2026-03-01T12:00:00.000Z",
    });

    await startGame(db, USER_ID, {
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-04-01T18:00:00.000Z",
    });

    const game = await db
      .select()
      .from(schema.games)
      .where(
        and(
          eq(schema.games.userId, USER_ID),
          eq(schema.games.clientId, GAME_ID),
        ),
      )
      .get();
    if (!game) throw new Error("Expected started game row");

    const snapshotRows = await db
      .select()
      .from(schema.gamePlayers)
      .where(
        and(
          eq(schema.gamePlayers.userId, USER_ID),
          eq(schema.gamePlayers.gameId, game.id),
        ),
      );

    expect(
      snapshotRows.map(({ teamPlayerId, name, number }) => ({
        teamPlayerId,
        name,
        number,
      })),
    ).toEqual([
      {
        teamPlayerId: insertedPlayers[0].id,
        name: "Madalena",
        number: 7,
      },
      {
        teamPlayerId: insertedPlayers[1].id,
        name: "Ines",
        number: 12,
      },
    ]);
  });

  test("startGame ignores archived players when enforcing MIN_ROSTER_SIZE", async () => {
    const db = getTestDb();
    const { team } = await seedHomeTeamWithRoster();

    await db
      .update(schema.teamPlayers)
      .set({ archivedAt: "2026-03-15T12:00:00.000Z" })
      .where(
        and(
          eq(schema.teamPlayers.userId, USER_ID),
          eq(schema.teamPlayers.teamId, team.id),
        ),
      );

    await expect(
      startGame(db, USER_ID, {
        id: GAME_ID,
        homeTeamId: TEAM_ID,
        createdAt: "2026-04-01T18:00:00.000Z",
      }),
    ).rejects.toThrow(StartGameRosterTooSmallError);
  });

  test("player-events API stores FK player IDs and preserves Madalena in history and CSV after reassigning #7 to Sofia", async () => {
    const db = getTestDb();
    const { team, insertedPlayers } = await seedHomeTeamWithRoster();

    await startGame(db, USER_ID, {
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-04-01T18:00:00.000Z",
    });

    await db
      .update(schema.games)
      .set({
        clockPhase: "firstHalf",
        clockAccumulatedMs: 180_000,
        clockRunningSinceMs: null,
        clockVersion: 1,
      })
      .where(
        and(
          eq(schema.games.userId, USER_ID),
          eq(schema.games.clientId, GAME_ID),
        ),
      );

    // Reject an unknown/foreign playerId.
    const invalidResponse = await playerEventsRoutes.request(
      "/",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          {
            id: testClientId(30),
            sequence: null,
            playerId: testClientId(99),
            gameId: GAME_ID,
            elapsedSeconds: 30,
            half: "firstHalf",
            eventType: "lostBall",
          },
        ]),
      },
      { userId: USER_ID },
    );
    expect(invalidResponse.status).toBe(400);

    const postResponse = await playerEventsRoutes.request(
      "/",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          {
            id: testClientId(31),
            sequence: null,
            playerId: MADALENA_ID,
            gameId: GAME_ID,
            elapsedSeconds: 45,
            half: "firstHalf",
            eventType: "shot",
            event: {
              outcome: "goal",
              situation: "openPlay",
              aim: "TopLeft",
              zone: "9m",
            },
          },
          {
            id: testClientId(32),
            sequence: null,
            playerId: INES_ID,
            gameId: GAME_ID,
            elapsedSeconds: 120,
            half: "firstHalf",
            eventType: "substitution",
            event: {
              playerInId: MADALENA_ID,
            },
          },
        ]),
      },
      { userId: USER_ID },
    );
    expect(postResponse.status).toBe(200);
    const created = (await postResponse.json()) as Array<{
      id: string;
      playerId: string;
      event?: { playerInId?: string };
    }>;
    expect(created[0]?.playerId).toBe(MADALENA_ID);
    expect(created[1]?.playerId).toBe(INES_ID);
    expect(created[1]?.event?.playerInId).toBe(MADALENA_ID);

    // Verify internal integer FKs were persisted on game_events.
    const storedEvents = await db
      .select()
      .from(schema.gameEvents)
      .where(eq(schema.gameEvents.userId, USER_ID));
    expect(storedEvents.map((row) => row.playerId)).toEqual([
      insertedPlayers[0].id,
      insertedPlayers[1].id,
    ]);
    expect(storedEvents[1]?.substitutionPlayerInId).toBe(insertedPlayers[0].id);

    // Soft-delete #7 Madalena via API and assign #7 to Sofia on the team roster.
    const deleteResponse = await teamPlayersRoutes.request(
      "/",
      {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([MADALENA_ID]),
      },
      { userId: USER_ID },
    );
    expect(deleteResponse.status).toBe(204);

    await db.insert(schema.teamPlayers).values({
      userId: USER_ID,
      clientId: SOFIA_ID,
      teamId: team.id,
      name: "Sofia",
      number: 7,
    });

    // Game-players collection still exposes Madalena for the match.
    const gamePlayersResponse = await gamePlayersRoutes.request(
      "/",
      { method: "GET" },
      { userId: USER_ID },
    );
    expect(gamePlayersResponse.status).toBe(200);
    expect(await gamePlayersResponse.json()).toEqual([
      {
        id: MADALENA_ID,
        gameId: GAME_ID,
        name: "Madalena",
        number: 7,
        isGoalkeeper: false,
      },
      {
        id: INES_ID,
        gameId: GAME_ID,
        name: "Ines",
        number: 12,
        isGoalkeeper: false,
      },
    ]);

    // GET /game-events still resolves Madalena's stable UUID even after archival.
    const getEventsResponse = await playerEventsRoutes.request(
      "/",
      { method: "GET" },
      { userId: USER_ID },
    );
    expect(getEventsResponse.status).toBe(200);
    const fetchedEvents = (await getEventsResponse.json()) as Array<{
      playerId: string;
      event?: { playerInId?: string };
    }>;
    expect(fetchedEvents[0]?.playerId).toBe(MADALENA_ID);
    expect(fetchedEvents[1]?.event?.playerInId).toBe(MADALENA_ID);

    // End the match and verify Past Games log + CSV preserve Madalena and her UUID.
    await db
      .delete(schema.activeGame)
      .where(eq(schema.activeGame.userId, USER_ID));

    const log = await getPastGameLog(GAME_ID);
    expect(log).not.toBeNull();
    expect(log?.players).toEqual([
      { id: MADALENA_ID, name: "Madalena", number: 7, isGoalkeeper: false },
      { id: INES_ID, name: "Ines", number: 12, isGoalkeeper: false },
    ]);
    const firstEvent = log?.events[0];
    expect(
      firstEvent && "playerId" in firstEvent ? firstEvent.playerId : null,
    ).toBe(MADALENA_ID);

    const csvPayload = await getPastGamePlayerEventsCsv(GAME_ID);
    expect(csvPayload).not.toBeNull();
    const lines = (csvPayload?.csv ?? "").trim().split("\n");
    expect(lines[0]).toBe(PLAYER_EVENTS_CSV_COLUMN_KEYS.join(","));
    expect(lines[1]).toContain(MADALENA_ID);
    expect(lines[1]).toContain("Madalena");
    expect(lines[1]).not.toContain("Sofia");
    expect(lines[2]).toContain(INES_ID);
    expect(lines[2]).toContain("Ines");
    expect(lines[2]).toContain(MADALENA_ID);
    expect(lines[2]).toContain("Madalena");
    expect(lines[2]).not.toContain("Sofia");
  });

  test("adding a late player mid-match adds them to the active game snapshot without overwriting reused numbers", async () => {
    const db = getTestDb();
    await seedHomeTeamWithRoster();

    await startGame(db, USER_ID, {
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-04-01T18:00:00.000Z",
    });

    // Soft-delete #7 Madalena mid-match.
    const deleteRes = await teamPlayersRoutes.request(
      "/",
      {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([MADALENA_ID]),
      },
      { userId: USER_ID },
    );
    expect(deleteRes.status).toBe(204);

    // Add both a late arrival (#9 Casey) and a reused shirt number (#7 Sofia).
    const CASEY_ID = testClientId(26);
    const postRes = await teamPlayersRoutes.request(
      "/",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          { id: CASEY_ID, teamId: TEAM_ID, name: "Casey", number: 9 },
          { id: SOFIA_ID, teamId: TEAM_ID, name: "Sofia", number: 7 },
        ]),
      },
      { userId: USER_ID },
    );
    expect(postRes.status).toBe(200);

    const gamePlayersResponse = await gamePlayersRoutes.request(
      "/",
      { method: "GET" },
      { userId: USER_ID },
    );
    expect(gamePlayersResponse.status).toBe(200);
    expect(await gamePlayersResponse.json()).toEqual([
      {
        id: MADALENA_ID,
        gameId: GAME_ID,
        name: "Madalena",
        number: 7,
        isGoalkeeper: false,
      },
      {
        id: CASEY_ID,
        gameId: GAME_ID,
        name: "Casey",
        number: 9,
        isGoalkeeper: false,
      },
      {
        id: INES_ID,
        gameId: GAME_ID,
        name: "Ines",
        number: 12,
        isGoalkeeper: false,
      },
    ]);
  });

  test("resetE2eUserData clears game_players for only the target user", async () => {
    const db = getTestDb();
    await seedHomeTeamWithRoster();

    await startGame(db, USER_ID, {
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-04-01T18:00:00.000Z",
    });
    await startGame(db, OTHER_USER_ID, {
      id: testClientId(12),
      homeTeamId: TEAM_ID,
      createdAt: "2026-04-01T18:05:00.000Z",
    });

    await resetE2eUserData(db, USER_ID);

    expect(
      await db
        .select()
        .from(schema.gamePlayers)
        .where(eq(schema.gamePlayers.userId, USER_ID)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(schema.gamePlayers)
        .where(eq(schema.gamePlayers.userId, OTHER_USER_ID)),
    ).toHaveLength(1);
  });

  test("database enforces foreign keys on game_players and player_events", async () => {
    const db = getTestDb();
    await expect(
      db.$client.execute(
        "INSERT INTO game_players (user_id, game_id, team_player_id, name, number) VALUES ('orphan', -1, -1, 'Ghost', 9)",
      ),
    ).rejects.toThrow(/foreign key/i);

    await seedHomeTeamWithRoster();
    await startGame(db, USER_ID, {
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-04-01T18:00:00.000Z",
    });
    const game = await db
      .select()
      .from(schema.games)
      .where(
        and(
          eq(schema.games.userId, USER_ID),
          eq(schema.games.clientId, GAME_ID),
        ),
      )
      .get();
    if (!game) throw new Error("Expected started game row");

    await expect(
      db.$client.execute({
        sql: "INSERT INTO game_players (user_id, game_id, team_player_id, name, number) VALUES (?, ?, ?, 'Ghost', 9)",
        args: [USER_ID, game.id, -999],
      }),
    ).rejects.toThrow(/foreign key/i);

    await expect(
      db.$client.execute({
        sql: "INSERT INTO game_events (user_id, client_id, player_id, game_id, elapsed_seconds, event_type, half) VALUES (?, ?, ?, ?, 10, 'lostBall', 'firstHalf')",
        args: [USER_ID, testClientId(90), -999, game.id],
      }),
    ).rejects.toThrow(/foreign key/i);
  });
});
