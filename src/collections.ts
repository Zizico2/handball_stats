import {
  collectionOptions,
  type DbClient,
  type InitialQueryBuilder,
} from "@tanstack/db";
import { environmentManager, type QueryClient } from "@tanstack/query-core";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import type {
  ActiveGame,
  Game,
  GameEvent,
  GameLineup,
  GamePlayer,
  QuickSubPair,
  Team,
  TeamPlayer,
} from "@/datamodel";
import {
  activeGameSchema,
  gameEventSchema,
  gameLineupSchema,
  gamePlayerSchema,
  gameSchema,
  isPlayerGameEvent,
  quickSubPairSchema,
  teamPlayerSchema,
  teamSchema,
} from "@/datamodel";
import {
  type CollectionQueryFns,
  createGameEventsMutation,
  createGamesMutation,
  createQuickSubPairsMutation,
  createTeamPlayersMutation,
  createTeamsMutation,
  deleteActiveGameMutation,
  deleteGameEventsMutation,
  deleteQuickSubPairsMutation,
  deleteTeamPlayersMutation,
  deleteTeamsMutation,
  upsertActiveGameMutation,
  upsertGamesMutation,
} from "@/sdk/client";

function queryFnsFor(client: DbClient): CollectionQueryFns {
  return client.requireDependency<CollectionQueryFns>("collectionQueries");
}

const ACTIVE_GAME_QUERY_KEY = ["active-game"] as const;
const GAME_EVENTS_QUERY_KEY = ["game-events"] as const;
const GAME_LINEUPS_QUERY_KEY = ["game-lineups"] as const;

/** How soon other tabs and devices see a clock or event change. */
export const ACTIVE_GAME_POLL_MS = 2000;

function hasActiveGameInCache(queryClient: QueryClient): boolean {
  return Boolean(
    queryClient.getQueryData<ActiveGame[]>(ACTIVE_GAME_QUERY_KEY)?.length,
  );
}

const syncedQueryClients = new WeakSet<QueryClient>();

/**
 * Coordinates game-event and lineup polling/refetches with active-game
 * lifecycle and clock/phase changes on the shared QueryClient.
 */
function ensureActiveGameEventSync(queryClient: QueryClient) {
  if (syncedQueryClients.has(queryClient)) {
    return;
  }
  syncedQueryClients.add(queryClient);

  let initialized = false;
  let previousActiveGame: ActiveGame | null = null;

  queryClient.getQueryCache().subscribe((event) => {
    if (
      event.query.queryKey.length !== 1 ||
      event.query.queryKey[0] !== ACTIVE_GAME_QUERY_KEY[0]
    ) {
      return;
    }

    if (event.type === "removed") {
      initialized = false;
      previousActiveGame = null;
      return;
    }

    if (event.type !== "updated") {
      return;
    }

    if (event.action.type !== "success" && event.action.type !== "setState") {
      return;
    }

    const nextActiveGame =
      (event.query.state.data as ActiveGame[] | undefined)?.at(0) ?? null;
    const prevActiveGame = previousActiveGame;
    const wasInitialized = initialized;
    initialized = true;
    previousActiveGame = nextActiveGame;

    if (environmentManager.isServer()) {
      return;
    }

    const eventsQuery = queryClient.getQueryCache().find({
      queryKey: GAME_EVENTS_QUERY_KEY,
      exact: true,
    });
    const lineupsQuery = queryClient.getQueryCache().find({
      queryKey: GAME_LINEUPS_QUERY_KEY,
      exact: true,
    });

    if (!wasInitialized) {
      if (nextActiveGame !== null) {
        eventsQuery?.setState({});
        lineupsQuery?.setState({});
      }
      return;
    }

    const matchOrClockChanged =
      prevActiveGame !== null &&
      nextActiveGame !== null &&
      (prevActiveGame.gameId !== nextActiveGame.gameId ||
        prevActiveGame.clock.version !== nextActiveGame.clock.version ||
        prevActiveGame.clock.phase !== nextActiveGame.clock.phase);

    if (
      matchOrClockChanged ||
      (prevActiveGame === null && nextActiveGame !== null)
    ) {
      void queryClient.refetchQueries({
        queryKey: GAME_EVENTS_QUERY_KEY,
        type: "active",
      });
      void queryClient.refetchQueries({
        queryKey: GAME_LINEUPS_QUERY_KEY,
        type: "active",
      });
      return;
    }

    if (prevActiveGame !== null && nextActiveGame === null) {
      eventsQuery?.setState({});
      lineupsQuery?.setState({});
    }
  });
}

export const gameEventsCollection = collectionOptions(
  "game-events",
  (client) => {
    const queryFns = queryFnsFor(client);
    const queryClient = client.requireDependency<QueryClient>("queryClient");
    ensureActiveGameEventSync(queryClient);

    let inFlightWrites = 0;
    let pendingMutationRefetches = 0;

    return queryCollectionOptions({
      id: "game-events",
      queryKey: [...GAME_EVENTS_QUERY_KEY],
      queryClient,
      schema: gameEventSchema,
      getKey: (item: GameEvent) => item.id,
      queryFn: async () => {
        if (inFlightWrites > 0 && pendingMutationRefetches === 0) {
          const cached = queryClient.getQueryData<GameEvent[]>(
            GAME_EVENTS_QUERY_KEY,
          );
          if (cached !== undefined) {
            return cached;
          }
        }
        return queryFns.listGameEventsQuery();
      },
      refetchInterval: () =>
        hasActiveGameInCache(queryClient) ? ACTIVE_GAME_POLL_MS : false,
      onInsert: async ({ transaction, collection }) => {
        const newItems = transaction.mutations
          .map((m) => m.modified)
          .filter(isPlayerGameEvent);
        if (newItems.length !== transaction.mutations.length) {
          throw new Error("Score events must be recorded via recordScore");
        }
        inFlightWrites++;
        let persistedItems: GameEvent[];
        try {
          persistedItems = await createGameEventsMutation(newItems);
        } finally {
          inFlightWrites--;
        }
        const persistedById = new Map(
          persistedItems.map((item) => [item.id, item]),
        );
        transaction.mutations.forEach((mutation) => {
          const persisted = persistedById.get(mutation.modified.id);
          if (!persisted) {
            throw new Error("Server response omitted an inserted game event");
          }
          mutation.modified = persisted;
        });
        pendingMutationRefetches++;
        try {
          await collection.utils.refetch();
        } finally {
          pendingMutationRefetches--;
        }
      },
      onDelete: async ({ transaction, collection }) => {
        const ids = transaction.mutations.map((m) => m.key);
        inFlightWrites++;
        try {
          await deleteGameEventsMutation(ids);
        } finally {
          inFlightWrites--;
        }
        pendingMutationRefetches++;
        try {
          await collection.utils.refetch();
        } finally {
          pendingMutationRefetches--;
        }
      },
    });
  },
);

export const gameLineupsCollection = collectionOptions(
  "game-lineups",
  (client) => {
    const queryFns = queryFnsFor(client);
    const queryClient = client.requireDependency<QueryClient>("queryClient");
    ensureActiveGameEventSync(queryClient);

    return queryCollectionOptions({
      id: "game-lineups",
      queryKey: [...GAME_LINEUPS_QUERY_KEY],
      queryClient,
      schema: gameLineupSchema,
      getKey: (item: GameLineup) => `${item.gameId}:${item.half}`,
      queryFn: () => queryFns.listGameLineupsQuery(),
      refetchInterval: () =>
        hasActiveGameInCache(queryClient) ? ACTIVE_GAME_POLL_MS : false,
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

export const archivedPlayersCollection = collectionOptions(
  "archived-players",
  (client) => {
    const queryFns = queryFnsFor(client);
    return queryCollectionOptions({
      id: "archived-players",
      queryKey: ["archived-players"],
      queryClient: client.requireDependency<QueryClient>("queryClient"),
      schema: teamPlayerSchema,
      getKey: (item: TeamPlayer) => item.id,
      queryFn: queryFns.listArchivedPlayersQuery,
    });
  },
);

export const archivedPlayersLiveQuery = {
  query: (q: InitialQueryBuilder) =>
    q.from({ player: archivedPlayersCollection }),
};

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

/** Discards a response that was overtaken by a newer clock change. */
export function keepNewestClock(
  current: ActiveGame | undefined,
  incoming: ActiveGame[],
): ActiveGame[] {
  return incoming.map((next) => {
    if (!current || current.gameId !== next.gameId) return next;
    return current.clock.version > next.clock.version ? current : next;
  });
}

export const activeGameCollection = collectionOptions(
  "active-game",
  (client) => {
    const queryFns = queryFnsFor(client);
    const queryClient = client.requireDependency<QueryClient>("queryClient");
    ensureActiveGameEventSync(queryClient);
    const queryKey = [...ACTIVE_GAME_QUERY_KEY];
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

export const gameEventsLiveQuery = {
  query: (q: InitialQueryBuilder) => q.from({ event: gameEventsCollection }),
};

export const gameLineupsLiveQuery = {
  query: (q: InitialQueryBuilder) => q.from({ lineup: gameLineupsCollection }),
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
    gameEventsCollection: client.collection(gameEventsCollection),
    gameLineupsCollection: client.collection(gameLineupsCollection),
    gamePlayersCollection: client.collection(gamePlayersCollection),
    gamesCollection: client.collection(gamesCollection),
    quickSubPairsCollection: client.collection(quickSubPairsCollection),
    archivedPlayersCollection: client.collection(archivedPlayersCollection),
    teamPlayersCollection: client.collection(teamPlayersCollection),
    teamsCollection: client.collection(teamsCollection),
  };
}

export type AppCollections = ReturnType<typeof materializeCollections>;
