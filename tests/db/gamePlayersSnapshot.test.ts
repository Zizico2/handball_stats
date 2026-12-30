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
  PAST_GAME_EVENTS_CSV_COLUMN_KEYS,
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
const LEGACY_GAME_ID = testClientId(11);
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

  test("startGame atomically snapshots only active home team players with stable internal and client IDs", async () => {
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
      snapshotRows.map(
        ({ teamPlayerId, teamPlayerClientId, name, number }) => ({
          teamPlayerId,
          teamPlayerClientId,
          name,
          number,
        }),
      ),
    ).toEqual([
      {
        teamPlayerId: insertedPlayers[0].id,
        teamPlayerClientId: MADALENA_ID,
        name: "Madalena",
        number: 7,
      },
      {
        teamPlayerId: insertedPlayers[1].id,
        teamPlayerClientId: INES_ID,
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

  test("player-events API persists stable player IDs, validates provided IDs, and survives soft-deleting #7 Madalena for #7 Sofia", async () => {
    const db = getTestDb();
    const { team, insertedPlayers } = await seedHomeTeamWithRoster();

    await startGame(db, USER_ID, {
      id: GAME_ID,
      homeTeamId: TEAM_ID,
      createdAt: "2026-04-01T18:00:00.000Z",
    });

    // Move match to firstHalf so live events are accepted.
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
            player: 7,
            playerId: testClientId(99),
            game_id: GAME_ID,
            ellapsed_seconds: 30,
            half: "firstHalf",
            eventType: "lostBall",
            eventGroup: "attack",
          },
        ]),
      },
      { userId: USER_ID },
    );
    expect(invalidResponse.status).toBe(400);

    // Insert a shot (explicit playerId) and a substitution (auto-resolved from game_players).
    const postResponse = await playerEventsRoutes.request(
      "/",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          {
            id: testClientId(31),
            sequence: null,
            player: 7,
            playerId: MADALENA_ID,
            game_id: GAME_ID,
            ellapsed_seconds: 45,
            half: "firstHalf",
            eventType: "shot",
            eventGroup: "attack",
            event: {
              goal: true,
              direction: "OnTarget",
              aim: "TopLeft",
              position: "9m+",
            },
          },
          {
            id: testClientId(32),
            sequence: null,
            player: 12,
            game_id: GAME_ID,
            ellapsed_seconds: 120,
            half: "firstHalf",
            eventType: "substitution",
            eventGroup: "substitution",
            event: {
              playerIn: 7,
            },
          },
        ]),
      },
      { userId: USER_ID },
    );
    expect(postResponse.status).toBe(200);
    const created = (await postResponse.json()) as Array<{
      id: string;
      playerId?: string;
      event?: { playerInId?: string };
    }>;
    expect(created[0]?.playerId).toBe(MADALENA_ID);
    expect(created[1]?.playerId).toBe(INES_ID);
    expect(created[1]?.event?.playerInId).toBe(MADALENA_ID);

    // Verify internal integer IDs were persisted on player_events.
    const storedEvents = await db
      .select()
      .from(schema.playerEvents)
      .where(eq(schema.playerEvents.userId, USER_ID));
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
      { id: MADALENA_ID, gameId: GAME_ID, name: "Madalena", number: 7 },
      { id: INES_ID, gameId: GAME_ID, name: "Ines", number: 12 },
    ]);

    // GET /player-events still resolves Madalena's stable UUID even after archival.
    const getEventsResponse = await playerEventsRoutes.request(
      "/",
      { method: "GET" },
      { userId: USER_ID },
    );
    expect(getEventsResponse.status).toBe(200);
    const fetchedEvents = (await getEventsResponse.json()) as Array<{
      playerId?: string;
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
    expect(log?.hasRosterSnapshot).toBe(true);
    expect(log?.unresolvedPlayerNumbers).toEqual([]);
    expect(log?.players).toEqual([
      { id: MADALENA_ID, name: "Madalena", number: 7 },
      { id: INES_ID, name: "Ines", number: 12 },
    ]);
    expect(log?.events[0]?.playerId).toBe(MADALENA_ID);

    const csvPayload = await getPastGamePlayerEventsCsv(GAME_ID);
    expect(csvPayload).not.toBeNull();
    const lines = (csvPayload?.csv ?? "").trim().split("\n");
    expect(lines[0]).toBe(PAST_GAME_EVENTS_CSV_COLUMN_KEYS.join(","));
    expect(lines[1]).toContain(MADALENA_ID);
    expect(lines[1]).toContain("Madalena");
    expect(lines[1]).not.toContain("Sofia");
    expect(lines[2]).toContain(INES_ID);
    expect(lines[2]).toContain("Ines");
    expect(lines[2]).toContain(MADALENA_ID);
    expect(lines[2]).toContain("Madalena");
    expect(lines[2]).not.toContain("Sofia");
  });

  test("legacy games without game_players fall back to active team_players and report missing numbers", async () => {
    const db = getTestDb();
    const { team } = await seedHomeTeamWithRoster();

    const [legacyGame] = await db
      .insert(schema.games)
      .values({
        userId: USER_ID,
        clientId: LEGACY_GAME_ID,
        homeTeamId: team.id,
        createdAt: "2025-11-10T18:00:00.000Z",
      })
      .returning();

    await db.insert(schema.playerEvents).values([
      {
        userId: USER_ID,
        clientId: testClientId(41),
        player: 7,
        gameId: legacyGame.id,
        ellapsedSeconds: 60,
        eventType: "shot",
        eventGroup: "attack",
        half: "firstHalf",
        shotGoal: true,
        shotDirection: "OnTarget",
        shotAim: "TopLeft",
        shotPosition: "9m+",
      },
      {
        userId: USER_ID,
        clientId: testClientId(42),
        player: 19,
        gameId: legacyGame.id,
        ellapsedSeconds: 90,
        eventType: "substitution",
        eventGroup: "substitution",
        half: "firstHalf",
        substitutionPlayerIn: 25,
      },
      {
        userId: USER_ID,
        clientId: testClientId(43),
        player: 12,
        gameId: legacyGame.id,
        ellapsedSeconds: 150,
        eventType: "twoMinuteSuspension",
        eventGroup: "sanction",
        half: "firstHalf",
        suspensionServedBy: 30,
      },
    ]);

    const log = await getPastGameLog(LEGACY_GAME_ID);
    expect(log).not.toBeNull();
    expect(log?.hasRosterSnapshot).toBe(false);
    expect(log?.players).toEqual([
      { id: MADALENA_ID, name: "Madalena", number: 7 },
      { id: INES_ID, name: "Ines", number: 12 },
    ]);
    expect(log?.unresolvedPlayerNumbers).toEqual([19, 25, 30]);

    const csvPayload = await getPastGamePlayerEventsCsv(LEGACY_GAME_ID);
    const lines = (csvPayload?.csv ?? "").trim().split("\n");
    expect(lines[1]).toContain("Madalena");
    // Unresolved players keep their recorded numbers with blank metadata cells.
    expect(lines[2]?.startsWith("19,")).toBe(true);
    expect(lines[2]?.endsWith(",,,,,,")).toBe(true);
  });

  test("snapshot game flags events whose shirt number is absent from the snapshot", async () => {
    const db = getTestDb();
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

    await db.insert(schema.playerEvents).values({
      userId: USER_ID,
      clientId: testClientId(51),
      player: 44,
      gameId: game.id,
      ellapsedSeconds: 30,
      eventType: "lostBall",
      eventGroup: "attack",
      half: "firstHalf",
    });

    const log = await getPastGameLog(GAME_ID);
    expect(log?.hasRosterSnapshot).toBe(true);
    expect(log?.unresolvedPlayerNumbers).toEqual([44]);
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
      { id: MADALENA_ID, gameId: GAME_ID, name: "Madalena", number: 7 },
      { id: CASEY_ID, gameId: GAME_ID, name: "Casey", number: 9 },
      { id: INES_ID, gameId: GAME_ID, name: "Ines", number: 12 },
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

  test("database rejects orphaned game_players rows for game_id and team_player_id", async () => {
    const db = getTestDb();
    await expect(
      db.$client.execute(
        "INSERT INTO game_players (user_id, game_id, team_player_id, team_player_client_id, name, number) VALUES ('orphan', -1, NULL, NULL, 'Ghost', 9)",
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
        sql: "INSERT INTO game_players (user_id, game_id, team_player_id, team_player_client_id, name, number) VALUES (?, ?, ?, NULL, 'Ghost', 9)",
        args: [USER_ID, game.id, -999],
      }),
    ).rejects.toThrow(/foreign key/i);
  });
});
