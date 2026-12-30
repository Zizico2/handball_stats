"use client";

import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import { ListSelectionModal } from "@/components/ui/ListSelectionModal";
import type { ClientId } from "@/datamodel";

interface PickSuspensionToEndDialogProps {
  activeSuspensions: ActiveSuspension[];
  getPlayerLabel: (playerId: ClientId) => string;
  open: boolean;
  onPick: (
    selection: { playerId: ClientId; suspensionId: ClientId } | null,
  ) => void;
}

export function PickSuspensionToEndDialog({
  activeSuspensions,
  getPlayerLabel,
  open,
  onPick,
}: PickSuspensionToEndDialogProps) {
  return (
    <ListSelectionModal
      isOpen={open}
      options={activeSuspensions.map((suspension) => ({
        text: `${getPlayerLabel(suspension.offenderId)} — served by ${getPlayerLabel(suspension.servedById)} — ${suspension.half === "firstHalf" ? "1st Half" : "2nd Half"} ${formatTime(suspension.ellapsedSeconds)}`,
        key: suspension.id,
        value: { playerId: suspension.offenderId, suspensionId: suspension.id },
      }))}
      title="End 2 Minute Suspension"
      onPickOption={onPick}
    />
  );
}

function formatTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
