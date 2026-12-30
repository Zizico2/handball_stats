"use client";

import { useCallback, useMemo } from "react";
import type { ClientId } from "@/datamodel";
import {
  buildPlayerLabelMap,
  buildPlayerNameByIdMap,
  formatPlayerLabel,
} from "@/lib/display/formatPlayerLabel";

interface PlayerLike {
  id?: ClientId | null;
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
    () => buildPlayerLabelMap(filteredPlayers),
    [filteredPlayers],
  );

  const nameByIdMap = useMemo(
    () => buildPlayerNameByIdMap(filteredPlayers),
    [filteredPlayers],
  );

  const getPlayerLabel = useCallback(
    (number: number, playerId?: ClientId | null) => {
      if (playerId != null) {
        const name = nameByIdMap[playerId];
        if (name !== undefined) {
          return `#${number} ${name}`;
        }
      }
      return (
        labelMap[number] ??
        formatPlayerLabel(number, filteredPlayers, teamId, playerId)
      );
    },
    [filteredPlayers, labelMap, nameByIdMap, teamId],
  );

  return { labelMap, getPlayerLabel };
}
