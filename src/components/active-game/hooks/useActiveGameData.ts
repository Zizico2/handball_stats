"use client";

import { useLiveSuspenseQuery } from "@tanstack/react-db";
import { useMemo } from "react";
import {
  activeGameLiveQuery,
  gameEventsLiveQuery,
  gameLineupsLiveQuery,
  gamePlayersLiveQuery,
  quickSubPairsLiveQuery,
  teamPlayersLiveQuery,
  teamsLiveQuery,
} from "@/collections";
import { getActivePlayers } from "@/components/active-game/utils/activePlayers";
import { getActiveSuspensions } from "@/components/active-game/utils/activeSuspensions";
import type { TeamPlayer } from "@/datamodel";
import { getDisqualifiedPlayerIds } from "@/lib/disqualifiedPlayers";
import { matchStatusFromClock } from "@/lib/matchControls";
import { filterQuickSubPairsForRoster } from "@/lib/quickSubPairs";

export function useActiveGameData() {
  const gameEvents = useLiveSuspenseQuery(gameEventsLiveQuery);

  const gameLineups = useLiveSuspenseQuery(gameLineupsLiveQuery);

  const activeGame = useLiveSuspenseQuery(activeGameLiveQuery);

  const teams = useLiveSuspenseQuery(teamsLiveQuery);

  const teamPlayers = useLiveSuspenseQuery(teamPlayersLiveQuery);

  const gamePlayers = useLiveSuspenseQuery(gamePlayersLiveQuery);

  const quickSubPairs = useLiveSuspenseQuery(quickSubPairsLiveQuery);

  const activeGameData = activeGame.data ?? null;
  const matchStatus = matchStatusFromClock(activeGameData?.clock ?? null);

  const selectedTeamPlayers = useMemo<TeamPlayer[]>(() => {
    if (!activeGameData) {
      return [];
    }

    const snapshotPlayers = gamePlayers.data
      .filter((player) => player.gameId === activeGameData.gameId)
      .map((player) => ({
        id: player.id,
        teamId: activeGameData.homeTeamId,
        name: player.name,
        number: player.number,
        isGoalkeeper: player.isGoalkeeper,
      }))
      .sort((left, right) => left.number - right.number);

    if (snapshotPlayers.length > 0) {
      return snapshotPlayers;
    }

    return teamPlayers.data
      .filter((player) => player.teamId === activeGameData.homeTeamId)
      .sort((left, right) => left.number - right.number);
  }, [activeGameData, gamePlayers.data, teamPlayers.data]);

  const activeGameEvents = useMemo(
    () =>
      activeGameData
        ? gameEvents.data.filter(
            (event) => event.gameId === activeGameData.gameId,
          )
        : [],
    [activeGameData, gameEvents.data],
  );

  const activeGameLineups = useMemo(
    () =>
      activeGameData
        ? gameLineups.data.filter(
            (lineup) => lineup.gameId === activeGameData.gameId,
          )
        : [],
    [activeGameData, gameLineups.data],
  );

  const currentHalfForStarting: "firstHalf" | "secondHalf" =
    matchStatus === "secondHalf" || matchStatus === "halftime"
      ? "secondHalf"
      : "firstHalf";

  const firstHalfStartingPlayerIds = useMemo(
    () =>
      activeGameLineups.find((lineup) => lineup.half === "firstHalf")
        ?.playerIds ?? [],
    [activeGameLineups],
  );

  const secondHalfStartingPlayerIds = useMemo(
    () =>
      activeGameLineups.find((lineup) => lineup.half === "secondHalf")
        ?.playerIds ?? [],
    [activeGameLineups],
  );

  const startingPlayerIds =
    currentHalfForStarting === "secondHalf"
      ? secondHalfStartingPlayerIds
      : firstHalfStartingPlayerIds;

  const activePlayerIds = useMemo(
    () => getActivePlayers(activeGameEvents, activeGameLineups),
    [activeGameEvents, activeGameLineups],
  );

  const activeSuspensions = useMemo(
    () => getActiveSuspensions(activeGameEvents),
    [activeGameEvents],
  );

  const disqualifiedPlayerIds = useMemo(
    () => getDisqualifiedPlayerIds(activeGameEvents),
    [activeGameEvents],
  );

  const teamQuickSubPairs = useMemo(() => {
    if (!activeGameData) {
      return [];
    }
    const teamPairs = quickSubPairs.data.filter(
      (pair) => pair.teamId === activeGameData.homeTeamId,
    );
    return filterQuickSubPairsForRoster(teamPairs, selectedTeamPlayers);
  }, [activeGameData, quickSubPairs.data, selectedTeamPlayers]);

  const teamName = useMemo(() => {
    if (activeGameData == null) {
      return null;
    }
    return (
      teams.data.find((team) => team.id === activeGameData.homeTeamId)?.name ??
      null
    );
  }, [activeGameData, teams.data]);

  return {
    activeGame,
    activeGameData,
    activeGameEvents,
    activeGameLineups,
    activePlayerIds,
    activeSuspensions,
    currentHalfForStarting,
    disqualifiedPlayerIds,
    firstHalfStartingPlayerIds,
    matchStatus,
    secondHalfStartingPlayerIds,
    selectedTeamPlayers,
    startingPlayerIds,
    teamName,
    teamQuickSubPairs,
  };
}
