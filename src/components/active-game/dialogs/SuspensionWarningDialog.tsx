"use client";

import { Stack } from "@astryxdesign/core/Stack";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import { Action as Button, Picker } from "@/components/ui/Court";
import type { ClientId } from "@/datamodel";

interface SuspensionWarningDialogProps {
  getPlayerLabel: (playerId: ClientId) => string;
  isBlocked?: boolean;
  isEnding?: boolean;
  onCancel: () => void;
  onContinue: () => void;
  onEndAndContinue?: (suspension: ActiveSuspension) => void;
  open: boolean;
  playerLabel: string;
  suspensions: ActiveSuspension[];
}

export function SuspensionWarningDialog({
  getPlayerLabel,
  isBlocked = false,
  isEnding = false,
  onCancel,
  onContinue,
  onEndAndContinue,
  open,
  playerLabel,
  suspensions,
}: SuspensionWarningDialogProps) {
  return (
    <Picker
      isOpen={open}
      title="Player has an active suspension"
      onClose={() => {
        if (!isEnding) onCancel();
      }}
    >
      {" "}
      <p>
        {playerLabel} is linked to an active 2 minute suspension. Do you want to
        record this event anyway?
      </p>
      <Stack gap={2}>
        {suspensions.map((suspension) => (
          <Stack gap={2} key={suspension.id}>
            <p>{getPlayerLabel(suspension.offenderId)}</p>
            <p>
              Served by {getPlayerLabel(suspension.servedById)} ·{" "}
              {suspension.half === "firstHalf" ? "1st Half" : "2nd Half"}{" "}
              {formatTime(suspension.ellapsedSeconds)}
            </p>
            {onEndAndContinue ? (
              <Button
                isDisabled={isEnding || isBlocked}
                isLoading={isEnding}
                size="sm"
                variant="secondary"
                onClick={() => onEndAndContinue(suspension)}
              >
                End suspension & continue
              </Button>
            ) : null}
          </Stack>
        ))}
      </Stack>
      <Button isDisabled={isEnding} variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
      <Button
        isDisabled={isEnding || isBlocked}
        variant="primary"
        onClick={onContinue}
      >
        Continue anyway
      </Button>
    </Picker>
  );
}

function formatTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
