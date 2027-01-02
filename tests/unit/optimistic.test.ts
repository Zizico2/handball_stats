import { DbClient } from "@tanstack/db";
import { QueryClient } from "@tanstack/query-core";
import { expect, test, vi } from "vitest";
import { gameEventsCollection, gamesCollection } from "@/collections";
import type { PlayerEvent } from "@/datamodel";
import * as api from "@/sdk/client";
import { testClientId } from "@/testing/clientId";

vi.mock("@/sdk/client", () => ({
  createGameEventsMutation: vi.fn(),
  deleteGameEventsMutation: vi.fn(),
  upsertGamesMutation: vi.fn(),
}));
test("optimistic event insertion adopts server values and failed deletes and updates roll back", async () => {
  const game = {
    id: testClientId(1),
    homeTeamId: testClientId(2),
    createdAt: "2026-01-15T10:00:00.000Z",
  };
  const draft: PlayerEvent = {
    sequence: null,
    id: testClientId(3),
    team: "us",
    gameId: game.id,
    playerId: testClientId(7),
    half: "firstHalf",
    elapsedSeconds: 17,
    eventType: "lostBall",
  };
  const saved = { ...draft, sequence: 91, elapsedSeconds: 15 };
  const rows: PlayerEvent[] = [];
  const queryClient = new QueryClient();
  const db = new DbClient({
    queryClient,
    collectionQueries: {
      listGamesQuery: async () => [game],
      listGameEventsQuery: async () => [...rows],
    },
  });
  try {
    const events = db.collection(gameEventsCollection),
      games = db.collection(gamesCollection);
    await Promise.all([events.preload(), games.preload()]);
    vi.mocked(api.createGameEventsMutation).mockImplementationOnce(async () => {
      rows.push(saved);
      return [saved];
    });
    const inserting = events.insert(draft);
    expect(events.get(draft.id)?.elapsedSeconds).toBe(17);
    await inserting.when("settled");
    expect(events.get(draft.id)?.elapsedSeconds).toBe(15);
    vi.mocked(api.deleteGameEventsMutation).mockRejectedValueOnce(
      Error("offline"),
    );
    const deleting = events.delete(draft.id);
    expect(events.has(draft.id)).toBe(false);
    await expect(deleting.when("settled")).rejects.toThrow("offline");
    expect(events.has(draft.id)).toBe(true);
    vi.mocked(api.upsertGamesMutation).mockRejectedValueOnce(Error("conflict"));
    const updating = games.update(game.id, (row) => {
      row.createdAt = "2026-02-01T10:00:00.000Z";
    });
    expect(games.get(game.id)?.createdAt).toBe("2026-02-01T10:00:00.000Z");
    await expect(updating.when("settled")).rejects.toThrow("conflict");
    expect(games.get(game.id)?.createdAt).toBe(game.createdAt);
  } finally {
    await db.cleanup();
    queryClient.clear();
  }
});
