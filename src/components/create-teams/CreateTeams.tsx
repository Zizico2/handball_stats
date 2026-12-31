"use client";

import { AddQuickSubPairDialog } from "@/components/create-teams/dialogs/AddQuickSubPairDialog";
import { CreateTeamDialog } from "@/components/create-teams/dialogs/CreateTeamDialog";
import { DeleteTeamDialog } from "@/components/create-teams/dialogs/DeleteTeamDialog";
import { useTeamManagement } from "@/components/create-teams/hooks/useTeamManagement";
import { TeamCard } from "@/components/create-teams/TeamCard";
import { Action as Button, Page } from "@/components/ui/Court";

function CreateTeams() {
  const {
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
  } = useTeamManagement();

  return (
    <>
      <Page title="Teams">
        <Button
          // Once a team exists, adding players is the main action.
          variant={teams.data.length ? "secondary" : "primary"}
          onClick={() => setCreateTeamOpen(true)}
        >
          Create Team
        </Button>
        {teams.data.map((team) => (
          <TeamCard
            key={team.id}
            pairs={quickSubPairs.data.filter((pair) => pair.teamId === team.id)}
            players={teamPlayers.data.filter(
              (player) => player.teamId === team.id,
            )}
            team={team}
            archived={archivedPlayers.data.filter((p) => p.teamId === team.id)}
            onAddQuickSubPair={() => setAddQuickSubTeamId(team.id)}
            onDeleteQuickSubPair={handleDeleteQuickSubPair}
            onDeleteTeam={() => requestDeleteTeam(team)}
          />
        ))}
      </Page>{" "}
      <CreateTeamDialog
        existingTeamNames={normalizedTeamNames}
        isOpen={createTeamOpen}
        onCancel={() => setCreateTeamOpen(false)}
        onCreateTeam={handleCreateTeam}
      />
      {addQuickSubTeamId !== null ? (
        <AddQuickSubPairDialog
          existingPairs={quickSubPairs.data.filter(
            (pair) => pair.teamId === addQuickSubTeamId,
          )}
          isOpen
          players={teamPlayers.data.filter(
            (player) => player.teamId === addQuickSubTeamId,
          )}
          onAdd={handleAddQuickSubPair}
          onCancel={() => setAddQuickSubTeamId(null)}
        />
      ) : null}
      <DeleteTeamDialog
        pairCount={
          teamDeletion
            ? quickSubPairs.data.filter(
                (pair) => pair.teamId === teamDeletion.team.id,
              ).length
            : 0
        }
        playerCount={
          teamDeletion
            ? teamPlayers.data.filter(
                (player) => player.teamId === teamDeletion.team.id,
              ).length
            : 0
        }
        status={teamDeletion?.status ?? "confirm"}
        team={teamDeletion?.team ?? null}
        onClose={closeDeleteTeam}
        onConfirm={() => {
          void handleDeleteTeam();
        }}
      />
    </>
  );
}

export default CreateTeams;
