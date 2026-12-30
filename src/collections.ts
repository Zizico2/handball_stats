import {
  collectionOptions,
  type DbClient,
  type InitialQueryBuilder,
} from "@tanstack/db";
import type { QueryClient } from "@tanstack/query-core";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import type {
  ActiveGame,
  Game,
  GamePlayer,
  PlayerEvent,
  QuickSubPair,
  Team,
  TeamPlayer,
} from "@/datamodel";
import {
  activeGameSchema,
  gamePlayerSchema,
  gameSchema,
  playerEventSchema,
  quickSubPairSchema,
  teamPlayerSchema,
  teamSchema,
} from "@/datamodel";
import {
  type CollectionQueryFns,
  createGamesMutation,
  createPlayerEventsMutation,
  createQuickSubPairsMutation,
  createTeamPlayersMutation,
  createTeamsMutation,
  deleteActiveGameMutation,
  deletePlayerEventsMutation,
  deleteQuickSubPairsMutation,
  deleteTeamPlayersMutation,
  deleteTeamsMutation,
  upsertActiveGameMutation,
  upsertGamesMutation,
} from "@/sdk/client";

function queryFnsFor(client: DbClient): CollectionQueryFns {
  return client.requireDependency<CollectionQueryFns>("collectionQueries");
}

export const playerEventsCollection = collectionOptions(
  "game-events",
  (client) => {
    const queryFns = queryFnsFor(client);
    return queryCollectionOptions({
      id: "game-events",
      queryKey: ["player-events"],
      queryClient: client.requireDependency<QueryClient>("queryClient"),
      schema: playerEventSchema,
      getKey: (item: PlayerEvent) => item.id,
      queryFn: queryFns.listPlayerEventsQuery,
      onInsert: async ({ transaction, collection }) => {
        const newItems = transaction.mutations.map((m) => m.modified);
        const persistedItems = await createPlayerEventsMutation(newItems);
        const persistedById = new Map(
          persistedItems.map((item) => [item.id, item]),
        );
        transaction.mutations.forEach((mutation) => {
          const persisted = persistedById.get(mutation.modified.id);
          if (!persisted) {
            throw new Error("Server response omitted an inserted player event");
          }
          mutation.modified = persisted;
        });
        await collection.utils.refetch();
      },
      onDelete: async ({ transaction, collection }) => {
        const ids = transaction.mutations.map((m) => m.key);
        await deletePlayerEventsMutation(ids);
        await collection.utils.refetch();
      },
    });
  },
);

export const teamsCollection = collectionOptions("teams", (client) => {
  const queryFns = queryFnsFor(client);
  return queryCollectionOptions({
    id: "teams",
    queryKey: ["teams"],
    queryClient: client.requireDependency<QueryClient>("queryClient"),
    schema: teamSchema,
    getKey: (item: Team) => item.id,
    queryFn: queryFns.listTeamsQuery,
    onInsert: async ({ transaction, collection }) => {
      const newItems = transaction.mutations.map((m) => m.modified);
      await createTeamsMutation(newItems);
      await collection.utils.refetch();
    },
    onDelete: async ({ transaction, collection }) => {
      const ids = transaction.mutations.map((m) => m.key);
      await deleteTeamsMutation(ids);
      await collection.utils.refetch();
    },
  });
});

export const teamPlayersCollection = collectionOptions(
  "team-players",
  (client) => {
    const queryFns = queryFnsFor(client);
    return queryCollectionOptions({
      id: "team-players",
      queryKey: ["team-players"],
      queryClient: client.requireDependency<QueryClient>("queryClient"),
      schema: teamPlayerSchema,
      getKey: (item: TeamPlayer) => item.id,
      queryFn: queryFns.listTeamPlayersQuery,
      onInsert: async ({ transaction, collection }) => {
        const newItems = transaction.mutations.map((m) => m.modified);
        await createTeamPlayersMutation(newItems);
        await Promise.all([
          collection.utils.refetch(),
          client.collection(gamePlayersCollection).utils.refetch(),
        ]);
      },
      onDelete: async ({ transaction, collection }) => {
        const ids = transaction.mutations.map((m) => m.key);
        await deleteTeamPlayersMutation(ids);
        await collection.utils.refetch();
      },
    });
  },
);

export const gamePlayersCollection = collectionOptions(
  "game-players",
  (client) => {
    const queryFns = queryFnsFor(client);
    return queryCollectionOptions({
      id: "game-players",
      queryKey: ["game-players"],
      queryClient: client.requireDependency<QueryClient>("queryClient"),
      schema: gamePlayerSchema,
      getKey: (item: GamePlayer) => `${item.gameId}:${item.id}`,
      queryFn: queryFns.listGamePlayersQuery,
    });
  },
);

export const quickSubPairsCollection = collectionOptions(
  "quick-sub-pairs",
  (client) => {
    const queryFns = queryFnsFor(client);
    return queryCollectionOptions({
      id: "quick-sub-pairs",
      queryKey: ["quick-sub-pairs"],
      queryClient: client.requireDependency<QueryClient>("queryClient"),
      schema: quickSubPairSchema,
      getKey: (item: QuickSubPair) => item.id,
      queryFn: queryFns.listQuickSubPairsQuery,
      onInsert: async ({ transaction, collection }) => {
        const newItems = transaction.mutations.map((m) => m.modified);
        await createQuickSubPairsMutation(newItems);
        await collection.utils.refetch();
      },
      onDelete: async ({ transaction, collection }) => {
        const ids = transaction.mutations.map((m) => m.key);
        await deleteQuickSubPairsMutation(ids);
        await collection.utils.refetch();
      },
    });
  },
);

export const gamesCollection = collectionOptions("games", (client) => {
  const queryFns = queryFnsFor(client);
  return queryCollectionOptions({
    id: "games",
    queryKey: ["games"],
    queryClient: client.requireDependency<QueryClient>("queryClient"),
    schema: gameSchema,
    getKey: (item: Game) => item.id,
    queryFn: queryFns.listGamesQuery,
    onInsert: async ({ transaction, collection }) => {
      const newItems = transaction.mutations.map((m) => m.modified);
      await createGamesMutation(newItems);
      await collection.utils.refetch();
    },
    onUpdate: async ({ transaction, collection }) => {
      const updatedItems = transaction.mutations.map((m) => m.modified);
      await upsertGamesMutation(updatedItems);
      await collection.utils.refetch();
    },
  });
});

/** How soon other tabs and devices see a clock change. */
export const ACTIVE_GAME_POLL_MS = 2000;

/** Discards a response that was overtaken by a newer clock change. */
export function keepNewestClock(
  current: ActiveGame | undefined,
  incoming: ActiveGame[],
): ActiveGame[] {
  return incoming.map((next) =>
    current?.gameId === next.gameId &&
    current.clock.version > next.clock.version
      ? current
      : next,
  );
}

export const activeGameCollection = collectionOptions(
  "active-game",
  (client) => {
    const queryFns = queryFnsFor(client);
    const queryClient = client.requireDependency<QueryClient>("queryClient");
    const queryKey = ["active-game"];
    return queryCollectionOptions({
      id: "active-game",
      queryKey,
      queryClient,
      schema: activeGameSchema,
      getKey: (item: ActiveGame) => item.id,
      queryFn: async () => {
        const incoming = await queryFns.listActiveGameQuery();
        const current = queryClient.getQueryData<ActiveGame[]>(queryKey);
        return keepNewestClock(current?.at(0), incoming);
      },
      refetchInterval: (query) =>
        query.state.data?.length ? ACTIVE_GAME_POLL_MS : false,
      onInsert: async ({ transaction, collection }) => {
        const newItems = transaction.mutations.map((m) => m.modified);
        await upsertActiveGameMutation(newItems);
        await collection.utils.refetch();
      },
      onDelete: async ({ transaction, collection }) => {
        const ids = transaction.mutations.map((m) => m.key);
        await deleteActiveGameMutation(ids);
        await collection.utils.refetch();
      },
    });
  },
);

export const playerEventsLiveQuery = {
  query: (q: InitialQueryBuilder) => q.from({ event: playerEventsCollection }),
};

export const teamsLiveQuery = {
  query: (q: InitialQueryBuilder) => q.from({ team: teamsCollection }),
};

export const teamPlayersLiveQuery = {
  query: (q: InitialQueryBuilder) => q.from({ player: teamPlayersCollection }),
};

export const gamePlayersLiveQuery = {
  query: (q: InitialQueryBuilder) => q.from({ player: gamePlayersCollection }),
};

export const quickSubPairsLiveQuery = {
  query: (q: InitialQueryBuilder) => q.from({ pair: quickSubPairsCollection }),
};

export const gamesLiveQuery = {
  query: (q: InitialQueryBuilder) => q.from({ game: gamesCollection }),
};

export const activeGameLiveQuery = {
  query: (q: InitialQueryBuilder) =>
    q.from({ activeGame: activeGameCollection }).findOne(),
};

export function materializeCollections(client: DbClient) {
  return {
    activeGameCollection: client.collection(activeGameCollection),
    gamePlayersCollection: client.collection(gamePlayersCollection),
    gamesCollection: client.collection(gamesCollection),
    playerEventsCollection: client.collection(playerEventsCollection),
    quickSubPairsCollection: client.collection(quickSubPairsCollection),
    teamPlayersCollection: client.collection(teamPlayersCollection),
    teamsCollection: client.collection(teamsCollection),
  };
}

export type AppCollections = ReturnType<typeof materializeCollections>;
