import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as schema from "@/db/schema";
import { resetE2eUserData } from "@/server/resetE2eUserData";
import { startGame } from "@/server/startGame";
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

const USER_ID = "user-snapshot";
const OTHER_USER_ID = "other-user-snapshot";
const TEAM_ID = testClientId(1);
const OTHER_TEAM_ID = testClientId(2);
const GAME_ID = testClientId(10);
const LEGACY_GAME_ID = testClientId(11);

async function seedHomeTeamWithRoster() {
  const db = getTestDb();
  const [team] = await db
    .insert(schema.teams)
    .values({ userId: USER_ID, clientId: TEAM_ID, name: "Snapshot Home" })
    .returning();
  await db.insert(schema.teamPlayers).values([
    {
      userId: USER_ID,
      clientId: testClientId(21),
      teamId: team.id,
      name: "Madalena",
      number: 7,
    },
    {
      userId: USER_ID,
      clientId: testClientId(22),
      teamId: team.id,
      name: "Ines",
      number: 12,
    },
  ]);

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

  return { team, otherUserTeam };
}

describe("match-day roster snapshot (libSQL)", () => {
  beforeEach(async () => {
    currentUserId = USER_ID;
    await resetAppTables();
  });

  test("startGame atomically snapshots only the home team's players for that user", async () => {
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
      snapshotRows.map(({ teamPlayerClientId, name, number }) => ({
        teamPlayerClientId,
        name,
        number,
      })),
    ).toEqual([
      { teamPlayerClientId: testClientId(21), name: "Madalena", number: 7 },
      { teamPlayerClientId: testClientId(22), name: "Ines", number: 12 },
    ]);
  });

  test("deleting #7 Madalena and adding #7 Sofia preserves Madalena in past game log and CSV", async () => {
    const db = getTestDb();
    const { team } = await seedHomeTeamWithRoster();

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

    await db.insert(schema.playerEvents).values([
      {
        userId: USER_ID,
        clientId: testClientId(31),
        player: 7,
        gameId: game.id,
        ellapsedSeconds: 45,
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
        clientId: testClientId(32),
        player: 12,
        gameId: game.id,
        ellapsedSeconds: 120,
        eventType: "substitution",
        eventGroup: "substitution",
        half: "firstHalf",
        substitutionPlayerIn: 7,
      },
    ]);

    // End the match.
    await db
      .delete(schema.activeGame)
      .where(eq(schema.activeGame.userId, USER_ID));

    // Delete #7 Madalena and assign #7 to Sofia on the team roster.
    await db
      .delete(schema.teamPlayers)
      .where(
        and(
          eq(schema.teamPlayers.userId, USER_ID),
          eq(schema.teamPlayers.clientId, testClientId(21)),
        ),
      );
    await db.insert(schema.teamPlayers).values({
      userId: USER_ID,
      clientId: testClientId(25),
      teamId: team.id,
      name: "Sofia",
      number: 7,
    });

    const log = await getPastGameLog(GAME_ID);
    expect(log).not.toBeNull();
    expect(log?.hasRosterSnapshot).toBe(true);
    expect(log?.unresolvedPlayerNumbers).toEqual([]);
    expect(log?.players).toEqual([
      { name: "Madalena", number: 7 },
      { name: "Ines", number: 12 },
    ]);

    const csvPayload = await getPastGamePlayerEventsCsv(GAME_ID);
    expect(csvPayload).not.toBeNull();
    const lines = (csvPayload?.csv ?? "").trim().split("\n");
    expect(lines[0]).toBe(PAST_GAME_EVENTS_CSV_COLUMN_KEYS.join(","));
    expect(lines[1]).toContain("Madalena");
    expect(lines[1]).not.toContain("Sofia");
    expect(lines[2]).toContain("Ines");
    expect(lines[2]).toContain("Madalena");
    expect(lines[2]).not.toContain("Sofia");
  });

  test("legacy games without game_players fall back to team_players and report missing numbers", async () => {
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
      { name: "Madalena", number: 7 },
      { name: "Ines", number: 12 },
    ]);
    expect(log?.unresolvedPlayerNumbers).toEqual([19, 25, 30]);

    const csvPayload = await getPastGamePlayerEventsCsv(LEGACY_GAME_ID);
    const lines = (csvPayload?.csv ?? "").trim().split("\n");
    expect(lines[1]).toContain("Madalena");
    // Unresolved players keep their recorded numbers with blank name cells.
    expect(lines[2]?.startsWith("19,")).toBe(true);
    expect(lines[2]?.endsWith(",,,")).toBe(true);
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

  test("database rejects orphaned game_players rows", async () => {
    const db = getTestDb();
    await expect(
      db.$client.execute(
        "INSERT INTO game_players (user_id, game_id, team_player_client_id, name, number) VALUES ('orphan', -1, NULL, 'Ghost', 9)",
      ),
    ).rejects.toThrow(/foreign key/i);
  });
});
