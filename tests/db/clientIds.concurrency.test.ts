import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  type ClientId,
  playerEventSchema,
  teamPlayerSchema,
} from "@/datamodel";
import * as schema from "@/db/schema";
import { testClientId } from "@/testing/clientId";
import { getTestDb, resetAppTables } from "./db";

vi.mock("server-only", () => ({}));

vi.mock("@/server/db", () => ({
  getDb: async () => getTestDb(),
}));

const { teamsRoutes } = await import("@/server/api/routes/collections/teams");
const { teamPlayersRoutes } = await import(
  "@/server/api/routes/collections/teamPlayers"
);
const { quickSubPairsRoutes } = await import(
  "@/server/api/routes/collections/quickSubPairs"
);
const { playerEventsRoutes } = await import(
  "@/server/api/routes/collections/playerEvents"
);

const USER_ID = "concurrent-client";

function post(routes: { request: typeof teamsRoutes.request }, body: unknown) {
  return routes.request(
    "/",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { userId: USER_ID },
  );
}

function remove(
  routes: { request: typeof teamsRoutes.request },
  body: unknown,
) {
  return routes.request(
    "/",
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { userId: USER_ID },
  );
}

async function seedRosteredGame(options: {
  teamClientId: ClientId;
  gameClientId: ClientId;
  players: Array<{ clientId: ClientId; name: string; number: number }>;
  clockPhase?: "notStarted" | "firstHalf" | "halftime" | "secondHalf";
  clockAccumulatedMs?: number;
  clockRunningSinceMs?: number | null;
}) {
  const db = getTestDb();
  const [team] = await db
    .insert(schema.teams)
    .values({ userId: USER_ID, clientId: options.teamClientId, name: "Home" })
    .returning();
  const teamPlayers = await db
    .insert(schema.teamPlayers)
    .values(
      options.players.map((p) => ({
        userId: USER_ID,
        clientId: p.clientId,
        teamId: team.id,
        name: p.name,
        number: p.number,
      })),
    )
    .returning();
  const [game] = await db
    .insert(schema.games)
    .values({
      userId: USER_ID,
      clientId: options.gameClientId,
      homeTeamId: team.id,
      createdAt: "2026-08-01T00:00:00.000Z",
      clockPhase: options.clockPhase ?? "notStarted",
      clockAccumulatedMs: options.clockAccumulatedMs ?? 0,
      clockRunningSinceMs: options.clockRunningSinceMs ?? null,
    })
    .returning();
  await db.insert(schema.gamePlayers).values(
    teamPlayers.map((p) => ({
      userId: USER_ID,
      gameId: game.id,
      teamPlayerId: p.id,
      name: p.name,
      number: p.number,
    })),
  );
  return { team, game, teamPlayers };
}

describe("client UUID concurrency (libSQL)", () => {
  beforeEach(resetAppTables);
  test("delayed events keep their original match time and never change halves", async () => {
    const db = getTestDb();
    const game_id = testClientId(2);
    const playerId = testClientId(70);
    const now = Date.now();
    await seedRosteredGame({
      teamClientId: testClientId(1),
      gameClientId: game_id,
      players: [{ clientId: playerId, name: "Alex", number: 7 }],
      clockPhase: "firstHalf",
      clockRunningSinceMs: now - 60000,
    });
    const event = {
      id: testClientId(3),
      game_id,
      playerId,
      eventType: "yellowCard",
      eventGroup: "sanction",
      ellapsed_seconds: 12,
      half: "firstHalf",
    };
    for (const seconds of [-1, 1.5, 120]) {
      expect(
        (
          await post(playerEventsRoutes, [
            { ...event, ellapsed_seconds: seconds },
          ])
        ).status,
      ).toBe(400);
    }
    const saved = await post(playerEventsRoutes, [event]);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject([event]);
    await db
      .update(schema.games)
      .set({
        clockPhase: "secondHalf",
        clockRunningSinceMs: now - 20000,
      })
      .where(eq(schema.games.clientId, game_id));
    expect(
      (await post(playerEventsRoutes, [{ ...event, id: testClientId(4) }]))
        .status,
    ).toBe(409);
    expect(await db.select().from(schema.playerEvents)).toMatchObject([
      { ellapsedSeconds: 12, half: "firstHalf" },
    ]);
  });

  test("a fast device clock is clamped even while the match is paused", async () => {
    const playerId = testClientId(71);
    await seedRosteredGame({
      teamClientId: testClientId(1),
      gameClientId: testClientId(2),
      players: [{ clientId: playerId, name: "Alex", number: 7 }],
      clockPhase: "firstHalf",
      clockAccumulatedMs: 60_000,
    });
    const send = (id: ClientId, ellapsed_seconds: number) =>
      post(playerEventsRoutes, [
        {
          id,
          game_id: testClientId(2),
          playerId,
          eventType: "yellowCard",
          eventGroup: "sanction",
          half: "firstHalf",
          ellapsed_seconds,
        },
      ]);
    const clamped = await send(testClientId(4), 90);
    expect(clamped.status).toBe(200);
    expect(await clamped.json()).toMatchObject([{ ellapsed_seconds: 60 }]);
    expect((await send(testClientId(5), 91)).status).toBe(400);
  });

  test("older negative jersey numbers stay readable but cannot be created", async () => {
    const [team] = await getTestDb()
      .insert(schema.teams)
      .values({ userId: USER_ID, clientId: testClientId(1), name: "Home" })
      .returning();
    await getTestDb()
      .insert(schema.teamPlayers)
      .values({
        userId: USER_ID,
        clientId: testClientId(2),
        teamId: team.id,
        name: "Alex",
        number: -5,
      });
    const response = await teamPlayersRoutes.request(
      "/",
      {},
      { userId: USER_ID },
    );
    expect(teamPlayerSchema.array().parse(await response.json())).toMatchObject(
      [{ number: -5 }],
    );
    const created = await post(teamPlayersRoutes, [
      {
        id: testClientId(3),
        teamId: testClientId(1),
        name: "Blake",
        number: -6,
      },
    ]);
    expect(created.status).toBe(400);
  });

  test("concurrent roster writes keep unique UUIDs and resolve internal team keys", async () => {
    const teamIds = [testClientId(1), testClientId(2)];
    const teamResponses = await Promise.all([
      post(teamsRoutes, [{ id: teamIds[0], name: "Home" }]),
      post(teamsRoutes, [{ id: teamIds[1], name: "Reserves" }]),
    ]);

    expect(teamResponses.map((response) => response.status)).toEqual([
      200, 200,
    ]);
    const teamRows = await getTestDb()
      .select()
      .from(schema.teams)
      .orderBy(asc(schema.teams.id));
    expect(new Set(teamRows.map((row) => row.clientId))).toEqual(
      new Set(teamIds),
    );
    expect(new Set(teamRows.map((row) => row.id)).size).toBe(2);

    const playerIds = [1, 2, 3, 4].map((id) => testClientId(100 + id));
    const playerResponses = await Promise.all(
      playerIds.map((id, index) =>
        post(teamPlayersRoutes, [
          {
            id,
            teamId: teamIds[0],
            name: `Player ${index + 1}`,
            number: index + 1,
          },
        ]),
      ),
    );
    expect(playerResponses.every((response) => response.status === 200)).toBe(
      true,
    );

    const pairIds = [testClientId(201), testClientId(202)];
    const pairResponses = await Promise.all([
      post(quickSubPairsRoutes, [
        {
          id: pairIds[0],
          teamId: teamIds[0],
          playerAId: playerIds[0],
          playerBId: playerIds[1],
        },
      ]),
      post(quickSubPairsRoutes, [
        {
          id: pairIds[1],
          teamId: teamIds[0],
          playerAId: playerIds[2],
          playerBId: playerIds[3],
        },
      ]),
    ]);
    expect(pairResponses.every((response) => response.status === 200)).toBe(
      true,
    );

    const homeTeam = teamRows.find((row) => row.clientId === teamIds[0]);
    if (!homeTeam) throw new Error("Home team was not inserted");
    const players = await getTestDb()
      .select()
      .from(schema.teamPlayers)
      .where(eq(schema.teamPlayers.userId, USER_ID));
    const pairs = await getTestDb()
      .select()
      .from(schema.quickSubPairs)
      .where(eq(schema.quickSubPairs.userId, USER_ID));
    expect(players).toHaveLength(4);
    expect(pairs).toHaveLength(2);
    expect(players.every((row) => row.teamId === homeTeam.id)).toBe(true);
    expect(pairs.every((row) => row.teamId === homeTeam.id)).toBe(true);
    expect(new Set(players.map((row) => row.clientId))).toEqual(
      new Set(playerIds),
    );
    expect(new Set(pairs.map((row) => row.clientId))).toEqual(new Set(pairIds));
  });

  test("two-tab events get distinct UUIDs and monotonic server sequences", async () => {
    const db = getTestDb();
    const teamClientId = testClientId(300);
    const gameClientId = testClientId(301);
    const p7 = testClientId(307);
    const p9 = testClientId(309);
    const p12 = testClientId(312);
    const { game } = await seedRosteredGame({
      teamClientId,
      gameClientId,
      players: [
        { clientId: p7, name: "Alex", number: 7 },
        { clientId: p9, name: "Casey", number: 9 },
        { clientId: p12, name: "Blake", number: 12 },
      ],
    });

    const eventBody = (id: ClientId, playerId: ClientId) => [
      {
        id,
        sequence: null,
        playerId,
        game_id: gameClientId,
        ellapsed_seconds: 0,
        half: "firstHalf",
        eventType: "startingPlayer",
        eventGroup: "substitution",
      },
    ];
    const firstIds = [testClientId(401), testClientId(402)];
    const responses = await Promise.all([
      post(playerEventsRoutes, eventBody(firstIds[0], p7)),
      post(playerEventsRoutes, eventBody(firstIds[1], p9)),
    ]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    const responseEvents = await Promise.all(
      responses.map(async (response) =>
        playerEventSchema
          .array()
          .parse(await response.json())
          .at(0),
      ),
    );
    expect(responseEvents.every((event) => event !== undefined)).toBe(true);
    const parsedResponseEvents = responseEvents.filter(
      (event) => event !== undefined,
    );
    expect(new Set(parsedResponseEvents.map((event) => event.id))).toEqual(
      new Set(firstIds),
    );
    const sequences = parsedResponseEvents.map((event) => event.sequence);
    expect(sequences.every((sequence) => sequence !== null)).toBe(true);
    const [first, second] = sequences.toSorted((a, b) => (a ?? 0) - (b ?? 0));
    if (first == null || second == null)
      throw new Error("Missing persisted sequence");
    expect(second).toBe(first + 1);

    await db
      .delete(schema.playerEvents)
      .where(
        eq(schema.playerEvents.clientId, firstIds[sequences.indexOf(second)]),
      );
    const thirdId = testClientId(403);
    const thirdResponse = await post(
      playerEventsRoutes,
      eventBody(thirdId, p12),
    );
    expect(thirdResponse.status).toBe(200);
    expect(await thirdResponse.json()).toEqual([
      expect.objectContaining({ id: thirdId, sequence: second + 1 }),
    ]);

    const rows = await db
      .select()
      .from(schema.playerEvents)
      .where(eq(schema.playerEvents.gameId, game.id))
      .orderBy(asc(schema.playerEvents.id));
    expect(rows.map((row) => row.id)).toEqual([first, second + 1]);
  });

  test("suspension end events reference one suspension and preserve both players", async () => {
    const db = getTestDb();
    const teamClientId = testClientId(500);
    const gameClientId = testClientId(501);
    const suspensionId = testClientId(502);
    const endId = testClientId(503);
    const p7 = testClientId(507);
    const p12 = testClientId(512);
    await seedRosteredGame({
      teamClientId,
      gameClientId,
      players: [
        { clientId: p7, name: "Alex", number: 7 },
        { clientId: p12, name: "Blake", number: 12 },
      ],
      clockPhase: "firstHalf",
      clockRunningSinceMs: Date.now() - 1_000,
    });

    const suspensionResponse = await post(playerEventsRoutes, [
      {
        id: suspensionId,
        sequence: null,
        playerId: p7,
        game_id: gameClientId,
        ellapsed_seconds: 0,
        half: "firstHalf",
        eventType: "twoMinuteSuspension",
        eventGroup: "sanction",
        event: { servedById: p12 },
      },
    ]);
    expect(suspensionResponse.status).toBe(200);
    const suspension = (await suspensionResponse.json())[0];
    expect(suspension).toMatchObject({
      id: suspensionId,
      playerId: p7,
      eventType: "twoMinuteSuspension",
      event: { servedById: p12 },
    });

    const endResponse = await post(playerEventsRoutes, [
      {
        id: endId,
        sequence: null,
        playerId: p7,
        game_id: gameClientId,
        ellapsed_seconds: 0,
        half: "firstHalf",
        eventType: "twoMinuteSuspensionEnded",
        eventGroup: "sanction",
        event: { suspensionId },
      },
    ]);
    expect(endResponse.status).toBe(200);
    expect((await endResponse.json())[0]).toMatchObject({
      id: endId,
      playerId: p7,
      eventType: "twoMinuteSuspensionEnded",
      event: { suspensionId },
    });

    const duplicateEndResponse = await post(playerEventsRoutes, [
      {
        id: testClientId(504),
        sequence: null,
        playerId: p7,
        game_id: gameClientId,
        ellapsed_seconds: 0,
        half: "firstHalf",
        eventType: "twoMinuteSuspensionEnded",
        eventGroup: "sanction",
        event: { suspensionId },
      },
    ]);
    expect(duplicateEndResponse.status).toBe(409);

    const invalidEndResponse = await post(playerEventsRoutes, [
      {
        id: testClientId(505),
        sequence: null,
        playerId: p7,
        game_id: gameClientId,
        ellapsed_seconds: 0,
        half: "firstHalf",
        eventType: "twoMinuteSuspensionEnded",
        eventGroup: "sanction",
        event: { suspensionId: testClientId(999) },
      },
    ]);
    expect(invalidEndResponse.status).toBe(400);

    const deleteResponse = await remove(playerEventsRoutes, [suspensionId]);
    expect(deleteResponse.status).toBe(204);
    const remainingLifecycleRows = await db
      .select()
      .from(schema.playerEvents)
      .where(eq(schema.playerEvents.userId, USER_ID));
    expect(
      remainingLifecycleRows.some(
        (row) => row.clientId === suspensionId || row.clientId === endId,
      ),
    ).toBe(false);
  });

  test("accepts a suspension start and end in the same POST batch", async () => {
    const teamClientId = testClientId(600);
    const gameClientId = testClientId(601);
    const suspensionId = testClientId(602);
    const endId = testClientId(603);
    const p7 = testClientId(607);
    await seedRosteredGame({
      teamClientId,
      gameClientId,
      players: [{ clientId: p7, name: "Alex", number: 7 }],
      clockPhase: "firstHalf",
      clockRunningSinceMs: Date.now() - 1_000,
    });

    const response = await post(playerEventsRoutes, [
      {
        id: suspensionId,
        sequence: null,
        playerId: p7,
        game_id: gameClientId,
        ellapsed_seconds: 0,
        half: "firstHalf",
        eventType: "twoMinuteSuspension",
        eventGroup: "sanction",
        event: { servedById: p7 },
      },
      {
        id: endId,
        sequence: null,
        playerId: p7,
        game_id: gameClientId,
        ellapsed_seconds: 0,
        half: "firstHalf",
        eventType: "twoMinuteSuspensionEnded",
        eventGroup: "sanction",
        event: { suspensionId },
      },
    ]);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      expect.objectContaining({
        id: suspensionId,
        playerId: p7,
        eventType: "twoMinuteSuspension",
        event: { servedById: p7 },
      }),
      expect.objectContaining({
        id: endId,
        playerId: p7,
        eventType: "twoMinuteSuspensionEnded",
        event: { suspensionId },
      }),
    ]);
  });

  test("concurrent duplicate suspension ends return 409 instead of 500", async () => {
    const teamClientId = testClientId(700);
    const gameClientId = testClientId(701);
    const suspensionId = testClientId(702);
    const p7 = testClientId(707);
    await seedRosteredGame({
      teamClientId,
      gameClientId,
      players: [{ clientId: p7, name: "Alex", number: 7 }],
      clockPhase: "firstHalf",
      clockRunningSinceMs: Date.now() - 1_000,
    });

    const suspensionResponse = await post(playerEventsRoutes, [
      {
        id: suspensionId,
        sequence: null,
        playerId: p7,
        game_id: gameClientId,
        ellapsed_seconds: 0,
        half: "firstHalf",
        eventType: "twoMinuteSuspension",
        eventGroup: "sanction",
        event: { servedById: p7 },
      },
    ]);
    expect(suspensionResponse.status).toBe(200);

    const endBody = (id: ClientId) => [
      {
        id,
        sequence: null,
        playerId: p7,
        game_id: gameClientId,
        ellapsed_seconds: 0,
        half: "firstHalf",
        eventType: "twoMinuteSuspensionEnded" as const,
        eventGroup: "sanction" as const,
        event: { suspensionId },
      },
    ];
    const responses = await Promise.all([
      post(playerEventsRoutes, endBody(testClientId(703))),
      post(playerEventsRoutes, endBody(testClientId(704))),
    ]);
    const statuses = responses.map((response) => response.status).toSorted();
    expect(statuses).toEqual([200, 409]);
  });
});
