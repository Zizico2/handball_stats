import { DbClient } from "@tanstack/db";
import { environmentManager, QueryClient } from "@tanstack/query-core";
import { DetailedError } from "hono/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  ACTIVE_GAME_POLL_MS,
  activeGameCollection,
  playerEventsCollection,
} from "@/collections";
import {
  awaitPlayerEventDeletionPersistence,
  awaitPlayerEventPersistence,
  insertPlayerEvent,
} from "@/components/active-game/utils/insertPlayerEvent";
import type { ActiveGame, MatchPhase, PlayerEvent } from "@/datamodel";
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
    createPlayerEventsMutation: vi.fn(),
    deletePlayerEventsMutation: vi.fn(),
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
    game_id: GAME_ID,
    playerId: testClientId(7),
    half: "firstHalf",
    ellapsed_seconds: 30,
    eventType: "shot",
    eventGroup: "attack",
    event: {
      position: "9m+",
      direction: "OnTarget",
      aim: "TopLeft",
      goal: true,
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
    game_id: GAME_ID,
    playerId: testClientId(7),
    half: "firstHalf",
    ellapsed_seconds: 45,
    eventType: "twoMinuteSuspensionEnded",
    eventGroup: "sanction",
    event: {
      suspensionId: testClientId(suspensionIdNum),
    },
  };
}

function setup(
  listActiveGameQuery: () => Promise<ActiveGame[]>,
  listPlayerEventsQuery: () => Promise<PlayerEvent[]> = async () => [],
) {
  const queryClient = new QueryClient();
  const db = new DbClient({
    queryClient,
    collectionQueries: { listActiveGameQuery, listPlayerEventsQuery },
  });
  return {
    collection: db.collection(activeGameCollection),
    activeGameCollection: db.collection(activeGameCollection),
    playerEventsCollection: db.collection(playerEventsCollection),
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
  vi.mocked(api.createPlayerEventsMutation).mockReset();
  vi.mocked(api.deletePlayerEventsMutation).mockReset();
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

test("polls player events on the active-game cadence only while a match is active", async () => {
  vi.useFakeTimers();
  const activeQuery = vi.fn(async () => [activeGame(1)]);
  const remoteGoal = goalEvent(101);
  const eventsQuery = vi.fn(async (): Promise<PlayerEvent[]> => []);
  const {
    activeGameCollection: active,
    playerEventsCollection: events,
    cleanup,
  } = setup(activeQuery, eventsQuery);
  const activeSub = active.subscribeChanges(() => undefined);
  const eventsSub = events.subscribeChanges(() => undefined);
  try {
    // Preload player events BEFORE active game to verify polling still starts.
    await events.preload();
    await active.preload();
    expect(events.size).toBe(0);

    eventsQuery.mockResolvedValue([remoteGoal]);
    await vi.advanceTimersByTimeAsync(ACTIVE_GAME_POLL_MS + 100);
    expect(events.get(remoteGoal.id)).toMatchObject(remoteGoal);

    // End the active game: polling for both active game and events must stop.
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

test("starts player-event polling when a match becomes active after starting empty", async () => {
  vi.useFakeTimers();
  const activeQuery = vi.fn(async (): Promise<ActiveGame[]> => []);
  const eventsQuery = vi.fn(async (): Promise<PlayerEvent[]> => []);
  const {
    activeGameCollection: active,
    playerEventsCollection: events,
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
  const serverRows: PlayerEvent[] = [];
  const eventsQuery = vi.fn(async () => [...serverRows]);
  const {
    activeGameCollection: active,
    playerEventsCollection: events,
    cleanup,
  } = setup(activeQuery, eventsQuery);
  const activeSub = active.subscribeChanges(() => undefined);
  const eventsSub = events.subscribeChanges(() => undefined);
  try {
    await Promise.all([active.preload(), events.preload()]);

    const localDraft = goalEvent(201, null);
    const persistedLocal = { ...localDraft, sequence: 50 };
    const remoteEvent = goalEvent(202, 51);
    let resolveInsert: (rows: PlayerEvent[]) => void = () => undefined;
    vi.mocked(api.createPlayerEventsMutation).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInsert = resolve;
        }),
    );

    const callsBeforeInsert = eventsQuery.mock.calls.length;
    const inserting = events.insert(localDraft);
    expect(events.get(localDraft.id)).toMatchObject(localDraft);

    // Advance past a full poll interval while the insert HTTP request is still in flight.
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

test("refetches player events immediately when active game clock version or phase changes", async () => {
  const activeQuery = vi.fn(async () => [activeGame(1, 0, "firstHalf")]);
  const remoteGoal = goalEvent(301);
  const eventsQuery = vi.fn(async (): Promise<PlayerEvent[]> => []);
  const {
    activeGameCollection: active,
    playerEventsCollection: events,
    cleanup,
  } = setup(activeQuery, eventsQuery);
  const activeSub = active.subscribeChanges(() => undefined);
  const eventsSub = events.subscribeChanges(() => undefined);
  try {
    await Promise.all([active.preload(), events.preload()]);
    expect(events.size).toBe(0);

    // Clock version bump (e.g. pause in another tab) triggers immediate event refresh.
    eventsQuery.mockResolvedValue([remoteGoal]);
    await active.utils.writeUpsert(activeGame(2, 15_000, "firstHalf"));
    await vi.waitFor(() => {
      expect(events.get(remoteGoal.id)).toMatchObject(remoteGoal);
    });

    // Phase transition (e.g. halftime) triggers another immediate event refresh.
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

test("coordinates refresh of active game and player events on visibilitychange and focus", async () => {
  const activeQuery = vi.fn(async () => [activeGame(1)]);
  const eventsQuery = vi.fn(async (): Promise<PlayerEvent[]> => []);
  const {
    activeGameCollection: active,
    playerEventsCollection: events,
    cleanup,
  } = setup(activeQuery, eventsQuery);
  const activeSub = active.subscribeChanges(() => undefined);
  const eventsSub = events.subscribeChanges(() => undefined);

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
    { activeGameCollection: active, playerEventsCollection: events },
    { targetDocument, targetWindow },
  );

  try {
    await Promise.all([active.preload(), events.preload()]);
    const activeCalls0 = activeQuery.mock.calls.length;
    const eventCalls0 = eventsQuery.mock.calls.length;

    // Hidden visibilitychange must not refresh.
    documentTarget.dispatchEvent(new Event("visibilitychange"));
    expect(activeQuery).toHaveBeenCalledTimes(activeCalls0);
    expect(eventsQuery).toHaveBeenCalledTimes(eventCalls0);

    // Becoming visible refreshes both collections together.
    const remoteGoal = goalEvent(401);
    activeQuery.mockResolvedValue([activeGame(2, 10_000)]);
    eventsQuery.mockResolvedValue([remoteGoal]);
    visibilityState = "visible";
    documentTarget.dispatchEvent(new Event("visibilitychange"));
    // Simultaneous focus event while refresh is in flight coalesces cleanly.
    targetWindow.dispatchEvent(new Event("focus"));

    await vi.waitFor(() => {
      expect(active.get(1)?.clock.version).toBe(2);
      expect(events.get(remoteGoal.id)).toMatchObject(remoteGoal);
    });

    // Window focus while visible also triggers a coordinated refresh.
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
    eventsSub.unsubscribe();
    activeSub.unsubscribe();
    await cleanup();
  }
});

test("reconciles stale-data conflicts by refetching both active game and player events", async () => {
  const existingEvent = goalEvent(501);
  const activeQuery = vi.fn(async () => [activeGame(1, 0, "firstHalf")]);
  const eventsQuery = vi.fn(async () => [existingEvent]);
  const {
    activeGameCollection: active,
    playerEventsCollection: events,
    cleanup,
  } = setup(activeQuery, eventsQuery);
  const collections = {
    activeGameCollection: active,
    playerEventsCollection: events,
  };
  const activeSub = active.subscribeChanges(() => undefined);
  const eventsSub = events.subscribeChanges(() => undefined);
  try {
    await Promise.all([active.preload(), events.preload()]);

    // 1. Ending a suspension already ended in another tab (409)
    const alreadyEndedError = httpError(
      409,
      "That suspension has already been ended",
    );
    const remoteEndedEvent = endSuspensionEvent(502, 500);
    vi.mocked(api.createPlayerEventsMutation).mockRejectedValueOnce(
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

    // 2. Recording an event after another tab switched halves (409)
    const halfChangedError = httpError(
      409,
      "The recorded half is no longer active",
    );
    vi.mocked(api.createPlayerEventsMutation).mockRejectedValueOnce(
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

    // 3. Undoing an event already deleted in another tab (409)
    const alreadyRemovedError = httpError(
      409,
      "That event was already removed",
    );
    vi.mocked(api.deletePlayerEventsMutation).mockRejectedValueOnce(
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

    // 4. Non-conflict network failure after a delete succeeded still reconciles silently.
    vi.mocked(api.deletePlayerEventsMutation).mockRejectedValueOnce(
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
    expect(events.get(remoteEndedEvent.id)).toBeUndefined();
  } finally {
    eventsSub.unsubscribe();
    activeSub.unsubscribe();
    await cleanup();
  }
});
