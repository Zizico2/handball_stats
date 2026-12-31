"use client";

import { useLiveSuspenseQuery } from "@tanstack/react-db";
import { useMemo, useRef, useState } from "react";
import type { AppCollections } from "@/collections";
import {
  archivedPlayersLiveQuery,
  quickSubPairsLiveQuery,
  teamPlayersLiveQuery,
  teamsLiveQuery,
} from "@/collections";
import type { ClientId, QuickSubPair, Team } from "@/datamodel";
import { createClientId } from "@/lib/clientId";

import { TeamHasGamesError } from "@/lib/teamDeletionErrors";
import { useAppCollections } from "@/useAppCollections";

export type TeamDeletionStatus = "confirm" | "pending" | "blocked" | "error";

export interface TeamDeletionState {
  status: TeamDeletionStatus;
  team: Team;
}

function evictDeletedTeamSetup(collections: AppCollections, teamId: ClientId) {
  // The API deletes these rows atomically; writeDelete also updates cached queries.
  const playerIds = collections.teamPlayersCollection.toArray
    .filter((player) => player.teamId === teamId && !player.$hasPendingWrites)
    .map((player) => player.id);
  const pairIds = collections.quickSubPairsCollection.toArray
    .filter((pair) => pair.teamId === teamId && !pair.$hasPendingWrites)
    .map((pair) => pair.id);

  if (playerIds.length > 0) {
    collections.teamPlayersCollection.utils.writeDelete(playerIds);
  }
  if (pairIds.length > 0) {
    collections.quickSubPairsCollection.utils.writeDelete(pairIds);
  }
}

export function useTeamManagement() {
  const collections = useAppCollections();
  const teams = useLiveSuspenseQuery(teamsLiveQuery);

  const archivedPlayers = useLiveSuspenseQuery(archivedPlayersLiveQuery);
  const teamPlayers = useLiveSuspenseQuery(teamPlayersLiveQuery);

  const quickSubPairs = useLiveSuspenseQuery(quickSubPairsLiveQuery);

  const [createTeamOpen, setCreateTeamOpen] = useState(false);
  const [addQuickSubTeamId, setAddQuickSubTeamId] = useState<ClientId | null>(
    null,
  );
  const [teamDeletion, setTeamDeletion] = useState<TeamDeletionState | null>(
    null,
  );
  const teamDeletionPendingRef = useRef(false);

  const normalizedTeamNames = useMemo(
    () => new Set(teams.data.map((team) => team.name.trim().toLowerCase())),
    [teams.data],
  );

  const handleCreateTeam = (name: string) => {
    const normalizedName = name.trim().toLowerCase();

    if (!normalizedName || normalizedTeamNames.has(normalizedName)) {
      return;
    }

    collections.teamsCollection.insert({
      id: createClientId(),
      name: name.trim(),
    });
    setCreateTeamOpen(false);
  };

  const requestDeleteTeam = (team: Team) => {
    if (teamDeletionPendingRef.current) return;
    setTeamDeletion({ status: "confirm", team });
  };

  const closeDeleteTeam = () => {
    if (teamDeletionPendingRef.current) return;
    setTeamDeletion(null);
  };

  const updateTeamDeletionStatus = (
    teamId: ClientId,
    status: TeamDeletionStatus,
  ) => {
    setTeamDeletion((current) =>
      current?.team.id === teamId ? { ...current, status } : current,
    );
  };

  const handleDeleteTeam = async () => {
    if (!teamDeletion || teamDeletionPendingRef.current) return;

    const { team } = teamDeletion;
    teamDeletionPendingRef.current = true;
    updateTeamDeletionStatus(team.id, "pending");

    try {
      const transaction = collections.teamsCollection.delete(team.id);
      await transaction.when("settled");
      evictDeletedTeamSetup(collections, team.id);
      setTeamDeletion(null);
    } catch (error) {
      try {
        await collections.teamsCollection.utils.refetch({ throwOnError: true });
      } catch (reconciliationError) {
        console.error("Failed to reconcile team deletion", reconciliationError);
        updateTeamDeletionStatus(
          team.id,
          error instanceof TeamHasGamesError ? "blocked" : "error",
        );
        return;
      }

      if (collections.teamsCollection.get(team.id) === undefined) {
        evictDeletedTeamSetup(collections, team.id);
        setTeamDeletion(null);
      } else {
        updateTeamDeletionStatus(
          team.id,
          error instanceof TeamHasGamesError ? "blocked" : "error",
        );
      }
    } finally {
      teamDeletionPendingRef.current = false;
    }
  };

  const handleAddQuickSubPair = (playerAId: ClientId, playerBId: ClientId) => {
    if (addQuickSubTeamId === null) return;
    collections.quickSubPairsCollection.insert({
      id: createClientId(),
      teamId: addQuickSubTeamId,
      playerAId,
      playerBId,
    });
    setAddQuickSubTeamId(null);
  };

  const handleDeleteQuickSubPair = (pair: QuickSubPair) => {
    collections.quickSubPairsCollection.delete(pair.id);
  };

  return {
    archivedPlayers,
    addQuickSubTeamId,
    closeDeleteTeam,
    createTeamOpen,
    handleAddQuickSubPair,
    handleCreateTeam,
    handleDeleteQuickSubPair,
    handleDeleteTeam,
    normalizedTeamNames,
    quickSubPairs,
    requestDeleteTeam,
    setAddQuickSubTeamId,
    setCreateTeamOpen,
    teamPlayers,
    teamDeletion,
    teams,
  };
}
