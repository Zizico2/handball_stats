"use client";

import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import type { TeamDeletionStatus } from "@/components/create-teams/hooks/useTeamManagement";
import type { Team } from "@/datamodel";

interface DeleteTeamDialogProps {
  pairCount: number;
  playerCount: number;
  status: TeamDeletionStatus;
  team: Team | null;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeleteTeamDialog({
  pairCount,
  playerCount,
  status,
  team,
  onClose,
  onConfirm,
}: DeleteTeamDialogProps) {
  const isPending = status === "pending";
  const isBlocked = status === "blocked";
  const isError = status === "error";

  return (
    <AlertDialog
      isOpen={!!team}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      title={
        isBlocked
          ? "Team can’t be deleted"
          : isError
            ? "Team deletion failed"
            : "Delete this team?"
      }
      description={
        isBlocked
          ? "This team has match history and must remain available for past games."
          : isError
            ? "Check your connection and try again."
            : `Delete ${team?.name}, ${playerCount} players and ${pairCount} quick substitution pairs?`
      }
      actionVariant={isBlocked ? "primary" : "destructive"}
      actionLabel={isBlocked ? "Close" : isError ? "Retry" : "Delete team"}
      isActionLoading={isPending}
      onAction={isBlocked ? onClose : onConfirm}
    />
  );
}
