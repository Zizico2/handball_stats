import type { ClientId, MatchClock, MatchClockCommand } from "@/datamodel";

export type MatchStatus = "firstHalf" | "halftime" | "secondHalf";

/** Null means the match has not started. */
export function matchStatusFromClock(
  clock: MatchClock | null,
): MatchStatus | null {
  return !clock || clock.phase === "notStarted" ? null : clock.phase;
}

export type PrimaryClockAction =
  | "start-first-half"
  | "start-halftime"
  | "start-second-half"
  | "toggle-pause"
  | null;

interface ActiveGameControlActions {
  onEndMatch: () => Promise<boolean>;
  onStartFirstHalf: () => void;
  onStartSecondHalf: () => void;
  onStartHalftime: () => Promise<boolean>;
  onReturnToFirstHalf: () => Promise<boolean>;
  clockVersion: number;
  onAdjustClock: (
    command: Extract<MatchClockCommand, { type: "adjust" }>,
  ) => Promise<boolean>;
  onTogglePause: () => void;
}

export interface ActiveGameControlsState extends ActiveGameControlActions {
  hasActiveGame: boolean;
  matchStatus: MatchStatus | null;
  isRunning: boolean;
  isClockMutationPending: boolean;
  disableStartFirstHalf: boolean;
  disableStartSecondHalf: boolean;
  teamName: string | null;
  gameId: ClientId | null;
  clockMinutes: number;
  clockSeconds: number;
  scoreLine: string;
  eventCount: number;
  primaryClockAction: PrimaryClockAction;
  primaryClockActionLabel: string | null;
  primaryClockActionDisabled: boolean;
}

const noop = () => {};
const asyncNoop = async () => false;

export function resolvePrimaryClockAction(params: {
  hasActiveGame: boolean;
  matchStatus: MatchStatus | null;
  isRunning: boolean;
  isClockMutationPending: boolean;
  disableStartFirstHalf: boolean;
  disableStartSecondHalf: boolean;
}): {
  action: PrimaryClockAction;
  label: string | null;
  disabled: boolean;
} {
  const {
    hasActiveGame,
    matchStatus,
    isRunning,
    isClockMutationPending,
    disableStartFirstHalf,
    disableStartSecondHalf,
  } = params;

  if (!hasActiveGame) {
    return { action: null, label: null, disabled: true };
  }

  if (matchStatus === null) {
    return {
      action: "start-first-half",
      label: "Start first half",
      disabled: disableStartFirstHalf || isClockMutationPending,
    };
  }

  if (matchStatus === "halftime") {
    return {
      action: "start-second-half",
      label: "Start second half",
      disabled: disableStartSecondHalf || isClockMutationPending,
    };
  }

  // firstHalf / secondHalf: pause and resume stay primary; phase changes live in overflow.
  return {
    action: "toggle-pause",
    label: isRunning ? "Pause" : "Resume",
    disabled: isClockMutationPending,
  };
}

export const initialActiveGameControlsState: ActiveGameControlsState = {
  hasActiveGame: false,
  matchStatus: null,
  isRunning: false,
  isClockMutationPending: false,
  disableStartFirstHalf: true,
  disableStartSecondHalf: true,
  teamName: null,
  gameId: null,
  clockMinutes: 0,
  clockSeconds: 0,
  scoreLine: "",
  clockVersion: 0,
  onAdjustClock: asyncNoop,
  eventCount: 0,
  primaryClockAction: null,
  primaryClockActionLabel: null,
  primaryClockActionDisabled: true,
  onEndMatch: asyncNoop,
  onStartFirstHalf: noop,
  onStartSecondHalf: noop,
  onStartHalftime: asyncNoop,
  onReturnToFirstHalf: asyncNoop,
  onTogglePause: noop,
};
