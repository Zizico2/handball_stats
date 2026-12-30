"use client";

import { useLiveSuspenseQuery } from "@tanstack/react-db";
import { useMemo } from "react";
import {
  activeGameLiveQuery,
  playerEventsLiveQuery,
  quickSubPairsLiveQuery,
  teamPlayersLiveQuery,
  teamsLiveQuery,
} from "@/collections";
import { getActivePlayers } from "@/components/active-game/utils/activePlayers";
import { getActiveSuspensions } from "@/components/active-game/utils/activeSuspensions";
import { getDisqualifiedPlayers } from "@/lib/disqualifiedPlayers";
import { matchStatusFromClock } from "@/lib/matchControls";

export function useActiveGameData() {
  const playerEvents = useLiveSuspenseQuery(playerEventsLiveQuery);

  const activeGame = useLiveSuspenseQuery(activeGameLiveQuery);

  const teams = useLiveSuspenseQuery(teamsLiveQuery);

  const teamPlayers = useLiveSuspenseQuery(teamPlayersLiveQuery);

  const quickSubPairs = useLiveSuspenseQuery(quickSubPairsLiveQuery);

  const activeGameData = activeGame.data ?? null;
  const matchStatus = matchStatusFromClock(activeGameData?.clock ?? null);

  const selectedTeamPlayers = useMemo(
    () =>
      teamPlayers.data
        .filter((player) => player.teamId === activeGame.data?.homeTeamId)
        .sort((left, right) => left.number - right.number),
    [activeGame.data?.homeTeamId, teamPlayers.data],
  );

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

  const startingPlayerNumbers = useMemo(
    () => startingEvents.map((event) => event.player),
    [startingEvents],
  );

  const firstHalfStartingPlayerNumbers = useMemo(
    () =>
      activeGameEvents
        .filter(
          (event) =>
            event.eventType === "startingPlayer" && event.half === "firstHalf",
        )
        .map((event) => event.player),
    [activeGameEvents],
  );

  const secondHalfStartingPlayerNumbers = useMemo(
    () =>
      activeGameEvents
        .filter(
          (event) =>
            event.eventType === "startingPlayer" && event.half === "secondHalf",
        )
        .map((event) => event.player),
    [activeGameEvents],
  );

  const activePlayerNumbers = useMemo(
    () => getActivePlayers(activeGameEvents),
    [activeGameEvents],
  );

  const activeSuspensions = useMemo(
    () => getActiveSuspensions(activeGameEvents),
    [activeGameEvents],
  );

  const disqualifiedPlayerNumbers = useMemo(
    () => getDisqualifiedPlayers(activeGameEvents),
    [activeGameEvents],
  );

  const teamQuickSubPairs = useMemo(
    () =>
      quickSubPairs.data.filter(
        (pair) => pair.teamId === activeGameData?.homeTeamId,
      ),
    [activeGameData?.homeTeamId, quickSubPairs.data],
  );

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
    activePlayerNumbers,
    activeSuspensions,
    currentHalfForStarting,
    disqualifiedPlayerNumbers,
    firstHalfStartingPlayerNumbers,
    matchStatus,
    secondHalfStartingPlayerNumbers,
    selectedTeamPlayers,
    startingPlayerNumbers,
    teamName,
    teamPlayers,
    teamQuickSubPairs,
  };
}
