import type { ClientId, TeamPlayer } from "@/datamodel";
import { createClientId } from "@/lib/clientId";
import type { RosterEntry } from "@/lib/roster/parseRosterText";
import { restorePlayer, updatePlayer } from "@/sdk/client";
import { useAppCollections } from "@/useAppCollections";

export function useRoster(teamId: ClientId) {
  const {
    teamPlayersCollection: players,
    archivedPlayersCollection: archived,
    quickSubPairsCollection: pairs,
  } = useAppCollections();
  async function refresh() {
    await Promise.all([players.utils.refetch(), archived.utils.refetch()]);
  }
  async function add(entries: RosterEntry[]) {
    try {
      await players
        .insert(
          entries.map((entry) => ({
            ...entry,
            isGoalkeeper: entry.isGoalkeeper ?? false,
            teamId,
            id: createClientId(),
          })),
        )
        .when("settled");
    } catch (error) {
      await players.utils.refetch();
      throw error;
    }
  }
  async function edit(player: TeamPlayer, entry: RosterEntry) {
    try {
      await updatePlayer(player.id, {
        name: entry.name,
        number: entry.number,
        isGoalkeeper: entry.isGoalkeeper ?? false,
      });
    } finally {
      await players.utils.refetch();
    }
  }
  async function restore(player: TeamPlayer, number: number) {
    try {
      await restorePlayer(player.id, number);
    } finally {
      await refresh();
    }
  }
  async function remove(player: TeamPlayer) {
    if (!players.get(player.id)) await players.utils.refetch();
    await players.delete(player.id).when("settled");
    // Archiving also deletes the player's pairs in the same server batch.
    await Promise.all([archived.utils.refetch(), pairs.utils.refetch()]);
  }
  return { add, edit, remove, restore };
}
