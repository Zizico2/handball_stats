import { hc, parseResponse } from "hono/client";
import type { MatchHalf, PutGameLineupBody, ScoreCommand } from "@/datamodel";
import {
  type ActiveGame,
  activeGameSchema,
  activeGameStateSchema,
  type ClientId,
  type Game,
  type GameEvent,
  type GameLineup,
  type GamePlayer,
  gameEventSchema,
  gameLineupSchema,
  gamePlayerSchema,
  gameSchema,
  type MatchClockCommand,
  type MatchClockCommandResult,
  matchClockCommandResultSchema,
  type PatchPlayerEventBody,
  type PlayerEvent,
  type QuickSubPair,
  quickSubPairSchema,
  type StartGameBody,
  startGameResultSchema,
  type Team,
  type TeamPlayer,
  teamPlayerSchema,
  teamSchema,
} from "@/datamodel";
import { recordServerTime, sampleServerTime } from "@/lib/serverTime";
import {
  isTeamHasGamesConflict,
  TeamHasGamesError,
} from "@/lib/teamDeletionErrors";
import type { ApiApp } from "@/server/api/app";

type ApiClient = ReturnType<typeof hc<ApiApp>>;

/** Measures the server clock from any response that reports its time. */
async function withServerTime<T extends { serverNowMs: number }>(
  request: () => Promise<T>,
): Promise<T> {
  const requestedAtMs = Date.now();
  const result = await request();
  recordServerTime(
    sampleServerTime(result.serverNowMs, requestedAtMs, Date.now()),
  );
  return result;
}

export type CollectionQueryFns = {
  listGameEventsQuery: () => Promise<GameEvent[]>;
  listGameLineupsQuery: () => Promise<GameLineup[]>;
  listTeamsQuery: () => Promise<Team[]>;
  listArchivedPlayersQuery: () => Promise<TeamPlayer[]>;
  listTeamPlayersQuery: () => Promise<TeamPlayer[]>;
  listGamePlayersQuery: () => Promise<GamePlayer[]>;
  listGamesQuery: () => Promise<Game[]>;
  listActiveGameQuery: () => Promise<ActiveGame[]>;
  listQuickSubPairsQuery: () => Promise<QuickSubPair[]>;
};

export function createCollectionQueries(client: ApiClient): CollectionQueryFns {
  return {
    async listGameEventsQuery() {
      return gameEventSchema
        .array()
        .parse(
          await parseResponse(client.api.collections["game-events"].$get()),
        );
    },
    async listGameLineupsQuery() {
      return gameLineupSchema
        .array()
        .parse(
          await parseResponse(client.api.collections["game-lineups"].$get()),
        );
    },
    async listTeamsQuery() {
      return teamSchema
        .array()
        .parse(await parseResponse(client.api.collections.teams.$get()));
    },
    async listArchivedPlayersQuery() {
      return teamPlayerSchema
        .array()
        .parse(
          await parseResponse(
            client.api.collections["team-players"].archived.$get(),
          ),
        );
    },
    async listTeamPlayersQuery() {
      return teamPlayerSchema
        .array()
        .parse(
          await parseResponse(client.api.collections["team-players"].$get()),
        );
    },
    async listGamePlayersQuery() {
      return gamePlayerSchema
        .array()
        .parse(
          await parseResponse(client.api.collections["game-players"].$get()),
        );
    },
    async listGamesQuery() {
      return gameSchema
        .array()
        .parse(await parseResponse(client.api.collections.games.$get()));
    },
    async listActiveGameQuery() {
      const { activeGame } = await withServerTime(async () =>
        activeGameStateSchema.parse(
          await parseResponse(client.api.collections["active-game"].$get()),
        ),
      );
      return activeGame ? [activeGame] : [];
    },
    async listQuickSubPairsQuery() {
      return quickSubPairSchema
        .array()
        .parse(
          await parseResponse(client.api.collections["quick-sub-pairs"].$get()),
        );
    },
  };
}

const apiClient = hc<ApiApp>("/");
export const collectionQueries = createCollectionQueries(apiClient);

export const {
  listActiveGameQuery,
  listGameEventsQuery,
  listGameLineupsQuery,
  listGamePlayersQuery,
  listGamesQuery,
  listQuickSubPairsQuery,
  listTeamPlayersQuery,
  listTeamsQuery,
} = collectionQueries;

export async function createGameEventsMutation(items: PlayerEvent[]) {
  return gameEventSchema
    .array()
    .parse(
      await parseResponse(
        apiClient.api.collections["game-events"].$post({ json: items }),
      ),
    );
}

export async function updateGameEventMutation(
  id: ClientId,
  json: PatchPlayerEventBody,
) {
  return gameEventSchema.parse(
    await parseResponse(
      apiClient.api.collections["game-events"][":id"].$patch({
        param: { id },
        json,
      }),
    ),
  );
}

export async function deleteGameEventsMutation(ids: ClientId[]) {
  await parseResponse(
    apiClient.api.collections["game-events"].$delete({ json: ids }),
  );
}

export async function saveGameLineupMutation(
  gameId: ClientId,
  half: MatchHalf,
  json: PutGameLineupBody,
) {
  return gameLineupSchema.parse(
    await parseResponse(
      apiClient.api.collections["game-lineups"][":gameId"][":half"].$put({
        param: { gameId, half },
        json,
      }),
    ),
  );
}

export async function createTeamsMutation(items: Team[]) {
  return teamSchema
    .array()
    .parse(
      await parseResponse(
        apiClient.api.collections.teams.$post({ json: items }),
      ),
    );
}

export async function deleteTeamsMutation(ids: ClientId[]) {
  try {
    await parseResponse(apiClient.api.collections.teams.$delete({ json: ids }));
  } catch (error) {
    if (isTeamHasGamesConflict(error)) {
      throw new TeamHasGamesError(error);
    }
    throw error;
  }
}

export async function createTeamPlayersMutation(items: TeamPlayer[]) {
  return teamPlayerSchema
    .array()
    .parse(
      await parseResponse(
        apiClient.api.collections["team-players"].$post({ json: items }),
      ),
    );
}

export async function updatePlayer(
  id: ClientId,
  json: Partial<Pick<TeamPlayer, "name" | "number" | "isGoalkeeper">>,
) {
  await parseResponse(
    apiClient.api.collections["team-players"][":id"].$patch({
      param: { id },
      json,
    }),
  );
}

export async function restorePlayer(id: ClientId, number: number) {
  await parseResponse(
    apiClient.api.collections["team-players"][":id"].restore.$post({
      param: { id },
      json: { number },
    }),
  );
}

export async function deleteTeamPlayersMutation(ids: ClientId[]) {
  await parseResponse(
    apiClient.api.collections["team-players"].$delete({ json: ids }),
  );
}

export async function createQuickSubPairsMutation(items: QuickSubPair[]) {
  return quickSubPairSchema
    .array()
    .parse(
      await parseResponse(
        apiClient.api.collections["quick-sub-pairs"].$post({ json: items }),
      ),
    );
}

export async function deleteQuickSubPairsMutation(ids: ClientId[]) {
  await parseResponse(
    apiClient.api.collections["quick-sub-pairs"].$delete({ json: ids }),
  );
}

export async function createGamesMutation(items: Game[]) {
  return gameSchema
    .array()
    .parse(
      await parseResponse(
        apiClient.api.collections.games.$post({ json: items }),
      ),
    );
}

export async function recordScoreMutation(gameId: string, json: ScoreCommand) {
  await parseResponse(
    apiClient.api.collections.games[":gameId"].score.$post({
      param: { gameId },
      json,
    }),
  );
}

export async function startGameMutation(body: StartGameBody) {
  return startGameResultSchema.parse(
    await parseResponse(
      apiClient.api.collections.games.start.$post({ json: body }),
    ),
  );
}

export async function upsertGamesMutation(items: Game[]) {
  return gameSchema
    .array()
    .parse(
      await parseResponse(
        apiClient.api.collections.games.$put({ json: items }),
      ),
    );
}

export async function upsertActiveGameMutation(items: ActiveGame[]) {
  return activeGameSchema
    .array()
    .parse(
      await parseResponse(
        apiClient.api.collections["active-game"].$put({ json: items }),
      ),
    );
}

export async function deleteActiveGameMutation(ids: 1[]) {
  await parseResponse(
    apiClient.api.collections["active-game"].$delete({ json: ids }),
  );
}

export async function sendMatchClockCommandMutation(
  gameId: ClientId,
  command: MatchClockCommand,
): Promise<MatchClockCommandResult> {
  return withServerTime(async () =>
    matchClockCommandResultSchema.parse(
      await parseResponse(
        apiClient.api.collections["match-clock"][":gameId"].$post({
          param: { gameId },
          json: command,
        }),
      ),
    ),
  );
}
