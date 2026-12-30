"use client";

import { useCallback, useMemo } from "react";
import type { ClientId } from "@/datamodel";
import {
  buildPlayerLabelByIdMap,
  formatPlayerLabelById,
} from "@/lib/display/formatPlayerLabel";

interface PlayerLike {
  id: ClientId;
  number: number;
  name: string;
  teamId?: ClientId;
}

export function usePlayerLabelMap(players: PlayerLike[], teamId?: ClientId) {
  const filteredPlayers = useMemo(
    () =>
      teamId === undefined
        ? players
        : players.filter((player) => player.teamId === teamId),
    [players, teamId],
  );

  const labelMap = useMemo(
    () => buildPlayerLabelByIdMap(filteredPlayers),
    [filteredPlayers],
  );

  const getPlayerLabel = useCallback(
    (playerId: ClientId) =>
      labelMap[playerId] ?? formatPlayerLabelById(playerId, filteredPlayers),
    [filteredPlayers, labelMap],
  );

  return { labelMap, getPlayerLabel };
}
