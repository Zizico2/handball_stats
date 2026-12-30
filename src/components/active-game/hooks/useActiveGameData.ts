"use client";

import { useLiveSuspenseQuery } from "@tanstack/react-db";
import { useMemo } from "react";
import {
  activeGameLiveQuery,
  gamePlayersLiveQuery,
  playerEventsLiveQuery,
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
  const playerEvents = useLiveSuspenseQuery(playerEventsLiveQuery);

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
        ? playerEvents.data.filter(
            (event) => event.game_id === activeGameData.gameId,
          )
        : [],
    [activeGameData, playerEvents.data],
  );

  const currentHalfForStarting =
    matchStatus === "secondHalf" || matchStatus === "halftime"
      ? "secondHalf"
      : "firstHalf";

  const startingEvents = useMemo(
    () =>
      activeGameEvents.filter(
        (event) =>
          event.eventType === "startingPlayer" &&
          event.half === currentHalfForStarting,
      ),
    [activeGameEvents, currentHalfForStarting],
  );

  const startingPlayerIds = useMemo(
    () => startingEvents.map((event) => event.playerId),
    [startingEvents],
  );

  const firstHalfStartingPlayerIds = useMemo(
    () =>
      activeGameEvents
        .filter(
          (event) =>
            event.eventType === "startingPlayer" && event.half === "firstHalf",
        )
        .map((event) => event.playerId),
    [activeGameEvents],
  );

  const secondHalfStartingPlayerIds = useMemo(
    () =>
      activeGameEvents
        .filter(
          (event) =>
            event.eventType === "startingPlayer" && event.half === "secondHalf",
        )
        .map((event) => event.playerId),
    [activeGameEvents],
  );

  const activePlayerIds = useMemo(
    () => getActivePlayers(activeGameEvents),
    [activeGameEvents],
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
