"use client";

import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Stack, StackItem } from "@astryxdesign/core/Stack";
import * as stylex from "@stylexjs/stylex";
import { type ReactNode, useState } from "react";
import { Action as Button, Digits } from "@/components/ui/Court";
import {
  formatClockRunningState,
  formatMatchPhase,
} from "@/lib/display/formatMatchPhase";
import { formatClockDigits } from "@/lib/display/formatMatchTime";
import type { MatchStatus } from "@/lib/matchControls";

const styles = stylex.create({
  primaryAction: {
    minHeight: 56,
    whiteSpace: "nowrap",
    paddingInline: 14,
  },
});

interface MatchClockProps {
  duration?: number;
  /** Extra action shown beside the primary clock button. */
  secondaryAction?: ReactNode;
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
  duration = 30,
  secondaryAction,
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
      <Stack direction="horizontal" align="center" justify="between" gap={2}>
        <StackItem size="static">
          <Digits overrun={minutes * 60 + seconds > duration * 60}>
            {clockDigits}
          </Digits>
        </StackItem>
        <StackItem size="static">
          <Stack direction="horizontal" align="center" gap={2}>
            {secondaryAction && (
              <StackItem size="static">{secondaryAction}</StackItem>
            )}
            {primaryActionLabel && (
              <StackItem size="static">
                <Button
                  variant="primary"
                  xstyle={styles.primaryAction}
                  isDisabled={primaryActionDisabled}
                  onClick={onPrimaryAction}
                >
                  {primaryActionLabel}
                </Button>
              </StackItem>
            )}
          </Stack>
        </StackItem>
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
