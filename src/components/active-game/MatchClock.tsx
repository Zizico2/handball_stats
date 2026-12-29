import { Stack } from "@astryxdesign/core/Stack";
import { Action as Button, Digits } from "@/components/ui/Court";
import type { MatchStatus } from "@/inGameControlsAtoms";
import {
  formatClockRunningState,
  formatMatchPhase,
} from "@/lib/display/formatMatchPhase";
import { formatClockDigits } from "@/lib/display/formatMatchTime";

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
  onStartHalftime?: () => void;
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
  onStartHalftime,
}: MatchClockProps) {
  const phaseLabel = formatMatchPhase(matchStatus);
  const runningLabel = formatClockRunningState(matchStatus, isRunning);

  return hasActiveGame ? (
    <Stack gap={1}>
      <Stack direction="horizontal" align="center" justify="between">
        <Digits>{formatClockDigits(minutes, seconds)}</Digits>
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
      <Stack direction="horizontal" justify="between" align="center">
        <span>
          {phaseLabel} · {runningLabel}
        </span>
        {showHalftimeAction && (
          <Button
            variant="ghost"
            isDisabled={halftimeDisabled}
            onClick={onStartHalftime}
          >
            Start halftime
          </Button>
        )}
      </Stack>
    </Stack>
  ) : null;
}
