import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type {
  ActiveGame,
  MatchClockCommand,
  MatchClockCommandResult,
} from "@/datamodel";
import * as schema from "@/db/schema";
import { applyMatchClockCommand } from "@/server/matchClock";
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
  });
});
