import { DbClient } from "@tanstack/db";
import { environmentManager, QueryClient } from "@tanstack/query-core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ACTIVE_GAME_POLL_MS, activeGameCollection } from "@/collections";
import type { ActiveGame } from "@/datamodel";
import { testClientId } from "@/testing/clientId";

function activeGame(version: number, accumulatedMs = 0): ActiveGame {
  return {
    id: 1,
    gameId: testClientId(10),
    homeTeamId: testClientId(1),
    clock: {
      phase: "firstHalf",
      accumulatedMs,
      runningSinceMs: null,
      firstHalfDurationMs: null,
      version,
    },
  };
}

function setup(listActiveGameQuery: () => Promise<ActiveGame[]>) {
  const queryClient = new QueryClient();
  const db = new DbClient({
    queryClient,
    collectionQueries: { listActiveGameQuery },
  });
  return {
    collection: db.collection(activeGameCollection),
    cleanup: async () => {
      await db.cleanup();
      queryClient.clear();
    },
  };
}

// Query never polls on a server, which is what Node looks like.
beforeEach(() => environmentManager.setIsServer(() => false));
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
