import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type {
  ActiveGame,
  MatchClockCommand,
  MatchClockCommandResult,
} from "@/datamodel";
import * as schema from "@/db/schema";
import { applyMatchClockCommand } from "@/server/matchClock";
import { recordScore } from "@/server/score";
import { testClientId } from "@/testing/clientId";
import { getTestDb, resetAppTables } from "./db";

vi.mock("@/server/db", () => ({
  getDb: async () => getTestDb(),
}));

const { matchClockRoutes } = await import(
  "@/server/api/routes/collections/matchClock"
);

const USER_ID = "user-clock";
const OTHER_USER_ID = "other-user";
const GAME_ID = testClientId(10);
const START = 1_000_000;

async function seedActiveMatch(userId: string) {
  const db = getTestDb();
  const [team] = await db
    .insert(schema.teams)
    .values({ userId, clientId: testClientId(1), name: "Home" })
    .returning();
  const players = await db
    .insert(schema.teamPlayers)
    .values([
      {
        userId,
        clientId: testClientId(11),
        teamId: team.id,
        name: "Alex",
        number: 7,
      },
      {
        userId,
        clientId: testClientId(12),
        teamId: team.id,
        name: "Casey",
        number: 9,
      },
      {
        userId,
        clientId: testClientId(13),
        teamId: team.id,
        name: "Blake",
        number: 12,
      },
    ])
    .returning();
  const [game] = await db
    .insert(schema.games)
    .values({
      userId,
      clientId: GAME_ID,
      homeTeamId: team.id,
      createdAt: "2026-01-01T00:00:00.000Z",
    })
    .returning();
  await db
    .insert(schema.activeGame)
    .values({ userId, gameId: game.id, homeTeamId: team.id });
  return { game, players };
}

function send(command: MatchClockCommand, secondsAfterStart: number) {
  return applyMatchClockCommand(
    getTestDb(),
    USER_ID,
    GAME_ID,
    command,
    START + secondsAfterStart * 1000,
  );
}

function clockOf(result: { activeGame: ActiveGame | null }) {
  if (!result.activeGame) throw new Error("Expected an active game");
  return result.activeGame.clock;
}

const pause = { type: "pause", half: "firstHalf" } as const;
const resume = { type: "resume", half: "firstHalf" } as const;

describe("match clock commands (libSQL)", () => {
  beforeEach(async () => {
    await resetAppTables();
    await seedActiveMatch(USER_ID);
    await seedActiveMatch(OTHER_USER_ID);
  });

  test("adjustment requires the current paused clock and updates halftime carry", async () => {
    await send({ type: "startFirstHalf" }, 0);
    const adjust = {
      type: "adjust",
      phase: "firstHalf",
      seconds: 75,
      version: 1,
    } as const;
    expect((await send(adjust, 1)).applied).toBe(false);
    await send(pause, 100);
    expect((await send(adjust, 101)).applied).toBe(false);
    expect(
      clockOf(await send({ ...adjust, version: 2 }, 102)).accumulatedMs,
    ).toBe(75000);
    await send({ type: "startHalftime" }, 103);
    expect(
      clockOf(
        await send(
          { ...adjust, phase: "halftime", version: 4, seconds: 90 },
          104,
        ),
      ).firstHalfDurationMs,
    ).toBe(90000);
    expect(
      clockOf(await send({ type: "startSecondHalf" }, 105)).firstHalfDurationMs,
    ).toBe(90000);
  });
  test("score writes are scoped, retry-safe, and cannot subtract below zero", async () => {
    const db = getTestDb();
    const goal = {
      id: testClientId(201),
      team: "opponent",
      scoreDelta: 1,
      eventType: "opponentGoal",
      half: "firstHalf",
    } as const;
    const remove = {
      ...goal,
      id: testClientId(202),
      eventType: "scoreAdjustment",
      scoreDelta: -1,
    } as const;
    expect(await recordScore(db, USER_ID, GAME_ID, goal)).toBe(false);
    await send({ type: "startFirstHalf" }, 0);
    await send(pause, 10);
    expect(await recordScore(db, USER_ID, GAME_ID, goal)).toBe(true);
    expect(await recordScore(db, USER_ID, GAME_ID, goal)).toBe(true);
    expect(
      await recordScore(db, USER_ID, GAME_ID, { ...remove, team: "us" }),
    ).toBe(false);
    expect(await recordScore(db, USER_ID, GAME_ID, remove)).toBe(true);
    expect(
      await recordScore(db, USER_ID, GAME_ID, {
        ...remove,
        id: testClientId(203),
      }),
    ).toBe(false);
    const userScoreEvents = await db
      .select()
      .from(schema.gameEvents)
      .where(eq(schema.gameEvents.userId, USER_ID));
    expect(userScoreEvents).toMatchObject([
      {
        clientId: goal.id,
        team: "opponent",
        scoreDelta: 1,
        eventType: "opponentGoal",
        half: "firstHalf",
        elapsedSeconds: 10,
      },
      {
        clientId: remove.id,
        team: "opponent",
        scoreDelta: -1,
        eventType: "scoreAdjustment",
        half: "firstHalf",
        elapsedSeconds: 10,
      },
    ]);
    const otherScoreEvents = await db
      .select()
      .from(schema.gameEvents)
      .where(eq(schema.gameEvents.userId, OTHER_USER_ID));
    expect(otherScoreEvents).toHaveLength(0);
    await send({ type: "startSecondHalf" }, 12);
    expect(
      await recordScore(db, USER_ID, GAME_ID, {
        ...goal,
        id: testClientId(204),
      }),
    ).toBe(false);
  });
  test("counts only play time through a whole match", async () => {
    expect(clockOf(await send({ type: "startFirstHalf" }, 0))).toEqual({
      phase: "firstHalf",
      accumulatedMs: 0,
      runningSinceMs: START,
      firstHalfDurationMs: null,
      version: 1,
    });
    expect(clockOf(await send(pause, 60))).toEqual({
      phase: "firstHalf",
      accumulatedMs: 60_000,
      runningSinceMs: null,
      firstHalfDurationMs: null,
      version: 2,
    });
    expect(clockOf(await send(resume, 105))).toEqual({
      phase: "firstHalf",
      accumulatedMs: 60_000,
      runningSinceMs: START + 105_000,
      firstHalfDurationMs: null,
      version: 3,
    });
    expect(clockOf(await send({ type: "startHalftime" }, 135))).toEqual({
      phase: "halftime",
      accumulatedMs: 90_000,
      runningSinceMs: null,
      firstHalfDurationMs: 90_000,
      version: 4,
    });
    expect(clockOf(await send({ type: "startSecondHalf" }, 735))).toEqual({
      phase: "secondHalf",
      accumulatedMs: 0,
      runningSinceMs: START + 735_000,
      firstHalfDurationMs: 90_000,
      version: 5,
    });
  });

  test("halftime keeps the elapsed time of a paused half", async () => {
    await send({ type: "startFirstHalf" }, 0);
    await send(pause, 20);
    expect(clockOf(await send({ type: "startHalftime" }, 50))).toMatchObject({
      phase: "halftime",
      accumulatedMs: 20_000,
      runningSinceMs: null,
      firstHalfDurationMs: 20_000,
    });
  });

  test("direct firstHalf to secondHalf records firstHalfDurationMs", async () => {
    await send({ type: "startFirstHalf" }, 0);
    await send(pause, 40);
    await send(resume, 100);
    expect(clockOf(await send({ type: "startSecondHalf" }, 150))).toEqual({
      phase: "secondHalf",
      accumulatedMs: 0,
      runningSinceMs: START + 150_000,
      firstHalfDurationMs: 90_000,
      version: 4,
    });
  });

  test("returns from halftime to first half paused with accumulated time preserved", async () => {
    await send({ type: "startFirstHalf" }, 0);
    await send(pause, 20);
    await send(resume, 30);
    await send({ type: "startHalftime" }, 56);

    const returned = await send({ type: "returnToFirstHalf" }, 70);
    expect(returned.applied).toBe(true);
    expect(clockOf(returned)).toEqual({
      phase: "firstHalf",
      accumulatedMs: 46_000,
      runningSinceMs: null,
      firstHalfDurationMs: null,
      version: 5,
    });

    const resumed = await send(resume, 80);
    expect(resumed.applied).toBe(true);
    expect(clockOf(resumed)).toEqual({
      phase: "firstHalf",
      accumulatedMs: 46_000,
      runningSinceMs: START + 80_000,
      firstHalfDurationMs: null,
      version: 6,
    });
  });

  test("returnToFirstHalf atomically removes draft second-half starting players", async () => {
    const db = getTestDb();
    await send({ type: "startFirstHalf" }, 0);

    const userGame = await db
      .select({ id: schema.games.id })
      .from(schema.games)
      .where(
        and(
          eq(schema.games.userId, USER_ID),
          eq(schema.games.clientId, GAME_ID),
        ),
      )
      .get();
    const otherGame = await db
      .select({ id: schema.games.id })
      .from(schema.games)
      .where(
        and(
          eq(schema.games.userId, OTHER_USER_ID),
          eq(schema.games.clientId, GAME_ID),
        ),
      )
      .get();
    const userPlayers = await db
      .select({ id: schema.teamPlayers.id, number: schema.teamPlayers.number })
      .from(schema.teamPlayers)
      .where(eq(schema.teamPlayers.userId, USER_ID));
    const otherPlayers = await db
      .select({ id: schema.teamPlayers.id, number: schema.teamPlayers.number })
      .from(schema.teamPlayers)
      .where(eq(schema.teamPlayers.userId, OTHER_USER_ID));
    const userPlayer7 = userPlayers.find((p) => p.number === 7)?.id;
    const userPlayer9 = userPlayers.find((p) => p.number === 9)?.id;
    const otherPlayer12 = otherPlayers.find((p) => p.number === 12)?.id;
    if (
      !userGame ||
      !otherGame ||
      !userPlayer7 ||
      !userPlayer9 ||
      !otherPlayer12
    )
      throw new Error("Expected seeded games and players");

    await db.insert(schema.gameLineups).values({
      userId: USER_ID,
      gameId: userGame.id,
      half: "firstHalf",
      playerId: userPlayer7,
    });
    await db.insert(schema.gameEvents).values({
      userId: USER_ID,
      clientId: testClientId(102),
      playerId: userPlayer7,
      gameId: userGame.id,
      elapsedSeconds: 15,
      eventType: "interception",
      half: "firstHalf",
    });

    await send({ type: "startHalftime" }, 30);

    await db.insert(schema.gameLineups).values([
      {
        userId: USER_ID,
        gameId: userGame.id,
        half: "secondHalf",
        playerId: userPlayer9,
      },
      {
        userId: OTHER_USER_ID,
        gameId: otherGame.id,
        half: "secondHalf",
        playerId: otherPlayer12,
      },
    ]);

    const returned = await send({ type: "returnToFirstHalf" }, 45);
    expect(returned.applied).toBe(true);
    expect(clockOf(returned)).toMatchObject({
      phase: "firstHalf",
      accumulatedMs: 30_000,
      runningSinceMs: null,
    });

    const remainingUserLineups = await db
      .select()
      .from(schema.gameLineups)
      .where(eq(schema.gameLineups.userId, USER_ID));
    expect(remainingUserLineups.map((row) => row.half)).toEqual(["firstHalf"]);

    const remainingUserEvents = await db
      .select()
      .from(schema.gameEvents)
      .where(eq(schema.gameEvents.userId, USER_ID));
    expect(remainingUserEvents.map((row) => row.clientId)).toEqual([
      testClientId(102),
    ]);

    const remainingOtherLineups = await db
      .select()
      .from(schema.gameLineups)
      .where(eq(schema.gameLineups.userId, OTHER_USER_ID));
    expect(remainingOtherLineups.map((row) => row.half)).toEqual([
      "secondHalf",
    ]);
  });

  test("returnToFirstHalf in secondHalf is a no-op and preserves second-half starters", async () => {
    const db = getTestDb();
    await send({ type: "startFirstHalf" }, 0);
    await send({ type: "startHalftime" }, 30);

    const userGame = await db
      .select({ id: schema.games.id })
      .from(schema.games)
      .where(
        and(
          eq(schema.games.userId, USER_ID),
          eq(schema.games.clientId, GAME_ID),
        ),
      )
      .get();
    const userPlayer7 = await db
      .select({ id: schema.teamPlayers.id })
      .from(schema.teamPlayers)
      .where(
        and(
          eq(schema.teamPlayers.userId, USER_ID),
          eq(schema.teamPlayers.number, 7),
        ),
      )
      .get();
    if (!userGame || !userPlayer7)
      throw new Error("Expected seeded game and player");

    await db.insert(schema.gameLineups).values({
      userId: USER_ID,
      gameId: userGame.id,
      half: "secondHalf",
      playerId: userPlayer7.id,
    });

    await send({ type: "startSecondHalf" }, 60);
    const result = await send({ type: "returnToFirstHalf" }, 90);
    expect(result.applied).toBe(false);
    expect(clockOf(result)).toMatchObject({
      phase: "secondHalf",
      version: 3,
    });

    const remaining = await db
      .select()
      .from(schema.gameLineups)
      .where(eq(schema.gameLineups.userId, USER_ID));
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.half).toBe("secondHalf");
  });

  test("never subtracts time when servers disagree on the clock", async () => {
    await send({ type: "startFirstHalf" }, 10);
    expect(clockOf(await send(pause, 9)).accumulatedMs).toBe(0);
  });

  test.each([
    ["pause before the match starts", [], pause],
    [
      "start the first half twice",
      [{ type: "startFirstHalf" }],
      { type: "startFirstHalf" },
    ],
    ["resume a running clock", [{ type: "startFirstHalf" }], resume],
    [
      "resume the first half at halftime",
      [{ type: "startFirstHalf" }, { type: "startHalftime" }],
      resume,
    ],
    [
      "pause the first half during the second",
      [{ type: "startFirstHalf" }, { type: "startSecondHalf" }],
      pause,
    ],
    [
      "return to halftime from the second half",
      [{ type: "startFirstHalf" }, { type: "startSecondHalf" }],
      { type: "startHalftime" },
    ],
    [
      "return to first half before the match starts",
      [],
      { type: "returnToFirstHalf" },
    ],
    [
      "return to first half during the first half",
      [{ type: "startFirstHalf" }],
      { type: "returnToFirstHalf" },
    ],
    [
      "return to first half during the second half",
      [{ type: "startFirstHalf" }, { type: "startSecondHalf" }],
      { type: "returnToFirstHalf" },
    ],
    [
      "return to first half twice",
      [
        { type: "startFirstHalf" },
        { type: "startHalftime" },
        { type: "returnToFirstHalf" },
      ],
      { type: "returnToFirstHalf" },
    ],
  ] as [string, MatchClockCommand[], MatchClockCommand][])(
    "an outdated command changes nothing: %s",
    async (_name, earlier, command) => {
      for (const [index, item] of earlier.entries()) await send(item, index);
      const result = await send(command, 100);
      expect(result.applied).toBe(false);
      expect(clockOf(result).version).toBe(earlier.length);
    },
  );

  test("simultaneous pauses from two devices apply once", async () => {
    await send({ type: "startFirstHalf" }, 0);
    const results = await Promise.all([send(pause, 30), send(pause, 31)]);
    expect(results.filter((result) => result.applied)).toHaveLength(1);
    expect(clockOf(results[0])).toEqual(clockOf(results[1]));
  });

  test("changes only the requesting user's match", async () => {
    await send({ type: "startFirstHalf" }, 0);
    const other = await getTestDb()
      .select()
      .from(schema.games)
      .where(
        and(
          eq(schema.games.userId, OTHER_USER_ID),
          eq(schema.games.clientId, GAME_ID),
        ),
      )
      .get();
    expect(other).toMatchObject({ clockPhase: "notStarted", clockVersion: 0 });
  });

  test("ignores a match that has ended", async () => {
    await getTestDb()
      .delete(schema.activeGame)
      .where(eq(schema.activeGame.userId, USER_ID));
    expect(await send({ type: "startFirstHalf" }, 0)).toEqual({
      applied: false,
      activeGame: null,
    });
  });

  test("the API validates commands and reports the server time", async () => {
    const request = (body: unknown) =>
      matchClockRoutes.request(
        `/${GAME_ID}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        { userId: USER_ID },
      );
    expect((await request({ type: "pause" })).status).toBe(400);

    const before = Date.now();
    const response = await request({ type: "startFirstHalf" });
    expect(response.status).toBe(200);
    const body = (await response.json()) as MatchClockCommandResult;
    expect(body.applied).toBe(true);
    expect(body.serverNowMs).toBeGreaterThanOrEqual(before);
    expect(clockOf(body).runningSinceMs).toBeGreaterThanOrEqual(before);

    const halftimeResponse = await request({ type: "startHalftime" });
    expect(halftimeResponse.status).toBe(200);
    const returnResponse = await request({ type: "returnToFirstHalf" });
    expect(returnResponse.status).toBe(200);
    const returnBody = (await returnResponse.json()) as MatchClockCommandResult;
    expect(returnBody.applied).toBe(true);
    expect(clockOf(returnBody)).toMatchObject({
      phase: "firstHalf",
      runningSinceMs: null,
    });
  });
});
