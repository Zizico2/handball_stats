import { DbClient } from "@tanstack/db";
import { QueryClient } from "@tanstack/query-core";
import { expect, test, vi } from "vitest";
import { gamesCollection, playerEventsCollection } from "@/collections";
import type { PlayerEvent } from "@/datamodel";
import * as api from "@/sdk/client";
import { testClientId } from "@/testing/clientId";

vi.mock("@/sdk/client", () => ({
  createPlayerEventsMutation: vi.fn(),
  deletePlayerEventsMutation: vi.fn(),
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
    game_id: game.id,
    playerId: testClientId(7),
    half: "firstHalf",
    ellapsed_seconds: 17,
    eventType: "startingPlayer",
    eventGroup: "substitution",
  };
  const saved = { ...draft, sequence: 91, ellapsed_seconds: 15 };
  const rows: PlayerEvent[] = [];
  const queryClient = new QueryClient();
  const db = new DbClient({
    queryClient,
    collectionQueries: {
      listGamesQuery: async () => [game],
      listPlayerEventsQuery: async () => [...rows],
    },
  });
  try {
    const events = db.collection(playerEventsCollection),
      games = db.collection(gamesCollection);
    await Promise.all([events.preload(), games.preload()]);
    vi.mocked(api.createPlayerEventsMutation).mockImplementationOnce(
      async () => {
        rows.push(saved);
        return [saved];
      },
    );
    const inserting = events.insert(draft);
    expect(events.get(draft.id)?.ellapsed_seconds).toBe(17);
    await inserting.when("settled");
    expect(events.get(draft.id)?.ellapsed_seconds).toBe(15);
    vi.mocked(api.deletePlayerEventsMutation).mockRejectedValueOnce(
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
