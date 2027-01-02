import { DbClient } from "@tanstack/db";
import { environmentManager, QueryClient } from "@tanstack/query-core";
import { DetailedError } from "hono/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  ACTIVE_GAME_POLL_MS,
  activeGameCollection,
  gameEventsCollection,
  gameLineupsCollection,
} from "@/collections";
import {
  awaitPlayerEventDeletionPersistence,
  awaitPlayerEventPersistence,
  insertPlayerEvent,
} from "@/components/active-game/utils/insertPlayerEvent";
import type {
  ActiveGame,
  GameEvent,
  GameLineup,
  MatchPhase,
  PlayerEvent,
} from "@/datamodel";
import {
  getStaleMatchConflictMessage,
  STALE_EVENT_REMOVED_MESSAGE,
  subscribeActiveMatchVisibilityRefresh,
} from "@/lib/activeMatchSync";
import * as api from "@/sdk/client";
import { testClientId } from "@/testing/clientId";

vi.mock("@/sdk/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/sdk/client")>();
  return {
    ...actual,
    createGameEventsMutation: vi.fn(),
    deleteGameEventsMutation: vi.fn(),
  };
});

const GAME_ID = testClientId(10);
const TEAM_ID = testClientId(1);

function activeGame(
  version: number,
  accumulatedMs = 0,
  phase: MatchPhase = "firstHalf",
): ActiveGame {
  return {
    id: 1,
    gameId: GAME_ID,
    homeTeamId: TEAM_ID,
    clock: {
      phase,
      accumulatedMs,
      runningSinceMs: null,
      firstHalfDurationMs: null,
      version,
    },
  };
}

function goalEvent(
  idNum: number,
  sequence: number | null = idNum,
): PlayerEvent {
  return {
    sequence,
    id: testClientId(idNum),
    team: "us",
    gameId: GAME_ID,
    playerId: testClientId(7),
    half: "firstHalf",
    elapsedSeconds: 30,
    eventType: "shot",
    event: {
      outcome: "goal",
      situation: "openPlay",
      zone: "9m",
      aim: "TopLeft",
    },
  };
}

function endSuspensionEvent(
  idNum: number,
  suspensionIdNum: number,
): PlayerEvent {
  return {
    sequence: null,
    id: testClientId(idNum),
    team: "us",
    gameId: GAME_ID,
    playerId: testClientId(7),
    half: "firstHalf",
    elapsedSeconds: 45,
    eventType: "twoMinuteSuspensionEnded",
    event: {
      suspensionId: testClientId(suspensionIdNum),
    },
  };
}

function setup(
  listActiveGameQuery: () => Promise<ActiveGame[]>,
  listGameEventsQuery: () => Promise<GameEvent[]> = async () => [],
  listGameLineupsQuery: () => Promise<GameLineup[]> = async () => [],
) {
  const queryClient = new QueryClient();
  const db = new DbClient({
    queryClient,
    collectionQueries: {
      listActiveGameQuery,
      listGameEventsQuery,
      listGameLineupsQuery,
    },
  });
  return {
    collection: db.collection(activeGameCollection),
    activeGameCollection: db.collection(activeGameCollection),
    gameEventsCollection: db.collection(gameEventsCollection),
    gameLineupsCollection: db.collection(gameLineupsCollection),
    cleanup: async () => {
      await db.cleanup();
      queryClient.clear();
    },
  };
}

function httpError(statusCode: number, data: string): DetailedError {
  return new DetailedError(`${statusCode} Error`, {
    statusCode,
    detail: { data, statusText: "Error" },
  });
}

// Query never polls on a server, which is what Node looks like.
beforeEach(() => {
  environmentManager.setIsServer(() => false);
  vi.mocked(api.createGameEventsMutation).mockReset();
  vi.mocked(api.deleteGameEventsMutation).mockReset();
});
afterEach(() => vi.useRealTimers());

test("a poll that started before a command cannot undo its result", async () => {
  const query = vi.fn(async () => [activeGame(1)]);
  const { collection, cleanup } = setup(query);
  try {
    await collection.preload();
    let respond: (rows: ActiveGame[]) => void = () => undefined;
    query.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          respond = resolve;
        }),
    );
    const polling = collection.utils.refetch();
    await collection.utils.writeUpsert(activeGame(2, 5_000));
    respond([activeGame(1)]);
    await polling;
    expect(collection.get(1)?.clock).toMatchObject({
      version: 2,
      accumulatedMs: 5_000,
    });

    query.mockResolvedValue([]);
    await collection.utils.refetch();
    expect(collection.get(1)).toBeUndefined();
  } finally {
    await cleanup();
  }
});

test("polls for changes from other clients only while a match is active", async () => {
  vi.useFakeTimers();
  const query = vi.fn(async () => [activeGame(1)]);
  const { collection, cleanup } = setup(query);
  const subscription = collection.subscribeChanges(() => undefined);
  try {
    await collection.preload();
    query.mockResolvedValue([activeGame(2)]);
    await vi.advanceTimersByTimeAsync(ACTIVE_GAME_POLL_MS + 100);
    expect(collection.get(1)?.clock.version).toBe(2);

    query.mockResolvedValue([]);
    await vi.advanceTimersByTimeAsync(ACTIVE_GAME_POLL_MS + 100);
    expect(collection.get(1)).toBeUndefined();
    const calls = query.mock.calls.length;
    await vi.advanceTimersByTimeAsync(ACTIVE_GAME_POLL_MS * 5);
    expect(query).toHaveBeenCalledTimes(calls);
  } finally {
    subscription.unsubscribe();
    await cleanup();
  }
});

test("polls game events on the active-game cadence only while a match is active", async () => {
  vi.useFakeTimers();
  const activeQuery = vi.fn(async () => [activeGame(1)]);
  const remoteGoal = goalEvent(101);
  const eventsQuery = vi.fn(async (): Promise<GameEvent[]> => []);
  const {
    activeGameCollection: active,
    gameEventsCollection: events,
    cleanup,
  } = setup(activeQuery, eventsQuery);
  const activeSub = active.subscribeChanges(() => undefined);
  const eventsSub = events.subscribeChanges(() => undefined);
  try {
    await events.preload();
    await active.preload();
    expect(events.size).toBe(0);

    eventsQuery.mockResolvedValue([remoteGoal]);
    await vi.advanceTimersByTimeAsync(ACTIVE_GAME_POLL_MS + 100);
    expect(events.get(remoteGoal.id)).toMatchObject(remoteGoal);

    activeQuery.mockResolvedValue([]);
    await vi.advanceTimersByTimeAsync(ACTIVE_GAME_POLL_MS + 100);
    expect(active.get(1)).toBeUndefined();

    const eventCallsAfterEnd = eventsQuery.mock.calls.length;
    await vi.advanceTimersByTimeAsync(ACTIVE_GAME_POLL_MS * 5);
    expect(eventsQuery).toHaveBeenCalledTimes(eventCallsAfterEnd);
  } finally {
    eventsSub.unsubscribe();
    activeSub.unsubscribe();
    await cleanup();
  }
});

test("starts game-event polling when a match becomes active after starting empty", async () => {
  vi.useFakeTimers();
  const activeQuery = vi.fn(async (): Promise<ActiveGame[]> => []);
  const eventsQuery = vi.fn(async (): Promise<GameEvent[]> => []);
  const {
    activeGameCollection: active,
    gameEventsCollection: events,
    cleanup,
  } = setup(activeQuery, eventsQuery);
  const activeSub = active.subscribeChanges(() => undefined);
  const eventsSub = events.subscribeChanges(() => undefined);
  try {
    await Promise.all([active.preload(), events.preload()]);
    const initialCalls = eventsQuery.mock.calls.length;
    await vi.advanceTimersByTimeAsync(ACTIVE_GAME_POLL_MS * 3);
    expect(eventsQuery).toHaveBeenCalledTimes(initialCalls);

    const firstGoal = goalEvent(102);
    activeQuery.mockResolvedValue([activeGame(1)]);
    eventsQuery.mockResolvedValue([firstGoal]);
    await active.utils.refetch();
    await vi.waitFor(() => {
      expect(events.get(firstGoal.id)).toMatchObject(firstGoal);
    });

    const secondGoal = goalEvent(103);
    eventsQuery.mockResolvedValue([firstGoal, secondGoal]);
    await vi.advanceTimersByTimeAsync(ACTIVE_GAME_POLL_MS + 100);
    expect(events.get(secondGoal.id)).toMatchObject(secondGoal);
  } finally {
    eventsSub.unsubscribe();
    activeSub.unsubscribe();
    await cleanup();
  }
});

test("does not clobber in-flight optimistic event writes during background polls", async () => {
  vi.useFakeTimers();
  const activeQuery = vi.fn(async () => [activeGame(1)]);
  const serverRows: GameEvent[] = [];
  const eventsQuery = vi.fn(async () => [...serverRows]);
  const {
    activeGameCollection: active,
    gameEventsCollection: events,
    cleanup,
  } = setup(activeQuery, eventsQuery);
  const activeSub = active.subscribeChanges(() => undefined);
  const eventsSub = events.subscribeChanges(() => undefined);
  try {
    await Promise.all([active.preload(), events.preload()]);

    const localDraft = goalEvent(201, null);
    const persistedLocal = { ...localDraft, sequence: 50 };
    const remoteEvent = goalEvent(202, 51);
    let resolveInsert: (rows: GameEvent[]) => void = () => undefined;
    vi.mocked(api.createGameEventsMutation).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInsert = resolve;
        }),
    );

    const callsBeforeInsert = eventsQuery.mock.calls.length;
    const inserting = events.insert(localDraft);
    expect(events.get(localDraft.id)).toMatchObject(localDraft);

    await vi.advanceTimersByTimeAsync(ACTIVE_GAME_POLL_MS + 100);
    expect(eventsQuery).toHaveBeenCalledTimes(callsBeforeInsert);
    expect(events.get(localDraft.id)).toMatchObject(localDraft);

    serverRows.push(persistedLocal, remoteEvent);
    resolveInsert([persistedLocal]);
    await inserting.when("settled");

    expect(events.get(localDraft.id)?.sequence).toBe(50);
    expect(events.get(remoteEvent.id)).toMatchObject(remoteEvent);
  } finally {
    eventsSub.unsubscribe();
    activeSub.unsubscribe();
    await cleanup();
  }
});

test("refetches game events immediately when active game clock version or phase changes", async () => {
  const activeQuery = vi.fn(async () => [activeGame(1, 0, "firstHalf")]);
  const remoteGoal = goalEvent(301);
  const eventsQuery = vi.fn(async (): Promise<GameEvent[]> => []);
  const {
    activeGameCollection: active,
    gameEventsCollection: events,
    cleanup,
  } = setup(activeQuery, eventsQuery);
  const activeSub = active.subscribeChanges(() => undefined);
  const eventsSub = events.subscribeChanges(() => undefined);
  try {
    await Promise.all([active.preload(), events.preload()]);
    expect(events.size).toBe(0);

    eventsQuery.mockResolvedValue([remoteGoal]);
    await active.utils.writeUpsert(activeGame(2, 15_000, "firstHalf"));
    await vi.waitFor(() => {
      expect(events.get(remoteGoal.id)).toMatchObject(remoteGoal);
    });

    const secondEvent = goalEvent(302);
    eventsQuery.mockResolvedValue([remoteGoal, secondEvent]);
    await active.utils.writeUpsert(activeGame(3, 30_000, "halftime"));
    await vi.waitFor(() => {
      expect(events.get(secondEvent.id)).toMatchObject(secondEvent);
    });
  } finally {
    eventsSub.unsubscribe();
    activeSub.unsubscribe();
    await cleanup();
  }
});

test("coordinates refresh of active game, events, and lineups on visibilitychange and focus", async () => {
  const activeQuery = vi.fn(async () => [activeGame(1)]);
  const eventsQuery = vi.fn(async (): Promise<GameEvent[]> => []);
  const lineupsQuery = vi.fn(async (): Promise<GameLineup[]> => []);
  const {
    activeGameCollection: active,
    gameEventsCollection: events,
    gameLineupsCollection: lineups,
    cleanup,
  } = setup(activeQuery, eventsQuery, lineupsQuery);
  const activeSub = active.subscribeChanges(() => undefined);
  const eventsSub = events.subscribeChanges(() => undefined);
  const lineupsSub = lineups.subscribeChanges(() => undefined);

  const documentTarget = new EventTarget();
  let visibilityState: DocumentVisibilityState = "hidden";
  const targetDocument = {
    get visibilityState() {
      return visibilityState;
    },
    addEventListener: documentTarget.addEventListener.bind(documentTarget),
    removeEventListener:
      documentTarget.removeEventListener.bind(documentTarget),
  };
  const targetWindow = new EventTarget();

  const unsubscribe = subscribeActiveMatchVisibilityRefresh(
    {
      activeGameCollection: active,
      gameEventsCollection: events,
      gameLineupsCollection: lineups,
    },
    { targetDocument, targetWindow },
  );

  try {
    await Promise.all([active.preload(), events.preload(), lineups.preload()]);
    const activeCalls0 = activeQuery.mock.calls.length;
    const eventCalls0 = eventsQuery.mock.calls.length;

    documentTarget.dispatchEvent(new Event("visibilitychange"));
    expect(activeQuery).toHaveBeenCalledTimes(activeCalls0);
    expect(eventsQuery).toHaveBeenCalledTimes(eventCalls0);

    const remoteGoal = goalEvent(401);
    activeQuery.mockResolvedValue([activeGame(2, 10_000)]);
    eventsQuery.mockResolvedValue([remoteGoal]);
    visibilityState = "visible";
    documentTarget.dispatchEvent(new Event("visibilitychange"));
    targetWindow.dispatchEvent(new Event("focus"));

    await vi.waitFor(() => {
      expect(active.get(1)?.clock.version).toBe(2);
      expect(events.get(remoteGoal.id)).toMatchObject(remoteGoal);
    });

    const secondGoal = goalEvent(402);
    activeQuery.mockResolvedValue([activeGame(3, 20_000)]);
    eventsQuery.mockResolvedValue([remoteGoal, secondGoal]);
    targetWindow.dispatchEvent(new Event("focus"));

    await vi.waitFor(() => {
      expect(active.get(1)?.clock.version).toBe(3);
      expect(events.get(secondGoal.id)).toMatchObject(secondGoal);
    });

    unsubscribe();
    const activeCallsAfterUnsub = activeQuery.mock.calls.length;
    const eventCallsAfterUnsub = eventsQuery.mock.calls.length;
    targetWindow.dispatchEvent(new Event("focus"));
    documentTarget.dispatchEvent(new Event("visibilitychange"));
    expect(activeQuery).toHaveBeenCalledTimes(activeCallsAfterUnsub);
    expect(eventsQuery).toHaveBeenCalledTimes(eventCallsAfterUnsub);
  } finally {
    unsubscribe();
    lineupsSub.unsubscribe();
    eventsSub.unsubscribe();
    activeSub.unsubscribe();
    await cleanup();
  }
});

test("reconciles stale-data conflicts by refetching active game, events, and lineups", async () => {
  const existingEvent = goalEvent(501);
  const activeQuery = vi.fn(async () => [activeGame(1, 0, "firstHalf")]);
  const eventsQuery = vi.fn(async () => [existingEvent]);
  const lineupsQuery = vi.fn(async (): Promise<GameLineup[]> => []);
  const {
    activeGameCollection: active,
    gameEventsCollection: events,
    gameLineupsCollection: lineups,
    cleanup,
  } = setup(activeQuery, eventsQuery, lineupsQuery);
  const collections = {
    activeGameCollection: active,
    gameEventsCollection: events,
    gameLineupsCollection: lineups,
  };
  const activeSub = active.subscribeChanges(() => undefined);
  const eventsSub = events.subscribeChanges(() => undefined);
  const lineupsSub = lineups.subscribeChanges(() => undefined);
  try {
    await Promise.all([active.preload(), events.preload(), lineups.preload()]);

    const alreadyEndedError = httpError(
      409,
      "That suspension has already been ended",
    );
    const remoteEndedEvent = endSuspensionEvent(502, 500);
    vi.mocked(api.createGameEventsMutation).mockRejectedValueOnce(
      alreadyEndedError,
    );
    activeQuery.mockResolvedValue([activeGame(2, 5_000, "firstHalf")]);
    eventsQuery.mockResolvedValue([existingEvent, remoteEndedEvent]);

    const staleEndTx = insertPlayerEvent(
      collections,
      endSuspensionEvent(503, 500),
    );
    await expect(
      awaitPlayerEventPersistence(collections, staleEndTx),
    ).rejects.toBe(alreadyEndedError);
    expect(getStaleMatchConflictMessage(alreadyEndedError)).toContain(
      "already ended in another tab",
    );
    expect(active.get(1)?.clock.version).toBe(2);
    expect(events.get(remoteEndedEvent.id)).toMatchObject(remoteEndedEvent);
    expect(events.get(testClientId(503))).toBeUndefined();

    const halfChangedError = httpError(
      409,
      "The recorded half is no longer active",
    );
    vi.mocked(api.createGameEventsMutation).mockRejectedValueOnce(
      halfChangedError,
    );
    activeQuery.mockResolvedValue([activeGame(3, 0, "secondHalf")]);
    eventsQuery.mockResolvedValue([existingEvent, remoteEndedEvent]);

    const staleShotTx = insertPlayerEvent(collections, goalEvent(504, null));
    await expect(
      awaitPlayerEventPersistence(collections, staleShotTx),
    ).rejects.toBe(halfChangedError);
    expect(getStaleMatchConflictMessage(halfChangedError)).toContain(
      "match half changed in another tab",
    );
    expect(active.get(1)?.clock.phase).toBe("secondHalf");
    expect(events.get(testClientId(504))).toBeUndefined();

    const alreadyRemovedError = httpError(
      409,
      "That event was already removed",
    );
    vi.mocked(api.deleteGameEventsMutation).mockRejectedValueOnce(
      alreadyRemovedError,
    );
    activeQuery.mockResolvedValue([activeGame(4, 1_000, "secondHalf")]);
    eventsQuery.mockResolvedValue([remoteEndedEvent]);

    const staleUndoTx = events.delete(existingEvent.id);
    await expect(
      awaitPlayerEventDeletionPersistence(
        collections,
        staleUndoTx,
        existingEvent.id,
      ),
    ).rejects.toBe(alreadyRemovedError);
    expect(getStaleMatchConflictMessage(alreadyRemovedError)).toBe(
      STALE_EVENT_REMOVED_MESSAGE,
    );
    expect(active.get(1)?.clock.version).toBe(4);
    expect(events.get(existingEvent.id)).toBeUndefined();

    vi.mocked(api.deleteGameEventsMutation).mockRejectedValueOnce(
      new Error("network lost"),
    );
    eventsQuery.mockResolvedValue([]);
    const lostResponseDeleteTx = events.delete(remoteEndedEvent.id);
    await expect(
      awaitPlayerEventDeletionPersistence(
        collections,
        lostResponseDeleteTx,
        remoteEndedEvent.id,
      ),
    ).resolves.toBeUndefined();
  } finally {
    lineupsSub.unsubscribe();
    eventsSub.unsubscribe();
    activeSub.unsubscribe();
    await cleanup();
  }
});
