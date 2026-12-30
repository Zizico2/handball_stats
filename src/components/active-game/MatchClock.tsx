"use client";

import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Stack } from "@astryxdesign/core/Stack";
import { useState } from "react";
import { Action as Button, Digits } from "@/components/ui/Court";
import {
  formatClockRunningState,
  formatMatchPhase,
} from "@/lib/display/formatMatchPhase";
import { formatClockDigits } from "@/lib/display/formatMatchTime";
import type { MatchStatus } from "@/lib/matchControls";

interface MatchClockProps {
  minutes: number;
  seconds: number;
  matchStatus: MatchStatus | null;
  isRunning: boolean;
  hasActiveGame: boolean;
  primaryActionLabel: string | null;
  primaryActionDisabled: boolean;
  onPrimaryAction: () => void;
  showHalftimeAction?: boolean;
  halftimeDisabled?: boolean;
  halftimePending?: boolean;
  onStartHalftime?: () => Promise<boolean>;
  showReturnToFirstHalfAction?: boolean;
  returnToFirstHalfDisabled?: boolean;
  onReturnToFirstHalf?: () => Promise<boolean>;
}

export function MatchClock({
  minutes,
  seconds,
  matchStatus,
  isRunning,
  hasActiveGame,
  primaryActionLabel,
  primaryActionDisabled,
  onPrimaryAction,
  showHalftimeAction = false,
  halftimeDisabled = true,
  halftimePending = false,
  onStartHalftime,
  showReturnToFirstHalfAction = false,
  returnToFirstHalfDisabled = true,
  onReturnToFirstHalf,
}: MatchClockProps) {
  const [halftimeConfirmOpen, setHalftimeConfirmOpen] = useState(false);
  const [isStartingHalftime, setIsStartingHalftime] = useState(false);
  const phaseLabel = formatMatchPhase(matchStatus);
  const runningLabel = formatClockRunningState(matchStatus, isRunning);
  const clockDigits = formatClockDigits(minutes, seconds);

  return hasActiveGame ? (
    <Stack gap={1}>
      <Stack direction="horizontal" align="center" justify="between">
        <Digits>{clockDigits}</Digits>
        {primaryActionLabel && (
          <Button
            variant="primary"
            isDisabled={primaryActionDisabled}
            onClick={onPrimaryAction}
          >
            {primaryActionLabel}
          </Button>
        )}
      </Stack>
      <Stack direction="horizontal" justify="between" align="center" gap={2}>
        <span>
          {phaseLabel} · {runningLabel}
        </span>
        {showHalftimeAction && (
          <Button
            variant="ghost"
            isDisabled={halftimeDisabled}
            onClick={() => setHalftimeConfirmOpen(true)}
          >
            Start halftime
          </Button>
        )}
        {showReturnToFirstHalfAction && (
          <Button
            variant="ghost"
            isDisabled={returnToFirstHalfDisabled}
            onClick={() => {
              void onReturnToFirstHalf?.();
            }}
          >
            Return to first half
          </Button>
        )}
      </Stack>
      {showHalftimeAction && (
        <AlertDialog
          isOpen={halftimeConfirmOpen}
          onOpenChange={(open) => {
            if (!isStartingHalftime) {
              setHalftimeConfirmOpen(open);
            }
          }}
          title="Start halftime?"
          description={`First half clock is at ${clockDigits}. You can return to the first half before starting the second half.`}
          actionLabel="Start halftime"
          actionVariant="primary"
          isActionLoading={isStartingHalftime || halftimePending}
          onAction={async () => {
            if (!onStartHalftime || isStartingHalftime || halftimeDisabled) {
              return;
            }
            setIsStartingHalftime(true);
            try {
              await onStartHalftime();
            } finally {
              setIsStartingHalftime(false);
              setHalftimeConfirmOpen(false);
            }
          }}
        />
      )}
    </Stack>
  ) : null;
}
