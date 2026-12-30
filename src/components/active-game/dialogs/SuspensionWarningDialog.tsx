"use client";

import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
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
      <Text as="p" display="block">
        {playerLabel} is linked to an active 2 minute suspension. Do you want to
        record this event anyway?
      </Text>
      <Stack gap={2}>
        {suspensions.map((suspension) => (
          <Stack gap={1.5} key={suspension.id}>
            <Text type="label" display="block">
              {getPlayerLabel(suspension.offenderId)}
            </Text>
            <Text type="supporting" display="block">
              Served by {getPlayerLabel(suspension.servedById)} ·{" "}
              {suspension.half === "firstHalf" ? "1st Half" : "2nd Half"}{" "}
              {formatTime(suspension.ellapsedSeconds)}
            </Text>
            {onEndAndContinue ? (
              <Button
                isDisabled={isEnding || isBlocked}
                isLoading={isEnding}
                size="sm"
                variant="secondary"
                width="100%"
                onClick={() => onEndAndContinue(suspension)}
              >
                End suspension & continue
              </Button>
            ) : null}
          </Stack>
        ))}
      </Stack>
      <Stack gap={2}>
        <Button
          isDisabled={isEnding || isBlocked}
          variant="primary"
          width="100%"
          onClick={onContinue}
        >
          Continue anyway
        </Button>
        <Button
          isDisabled={isEnding}
          variant="ghost"
          width="100%"
          onClick={onCancel}
        >
          Cancel
        </Button>
      </Stack>
    </Picker>
  );
}

function formatTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
