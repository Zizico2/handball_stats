import type { TeamPlayer } from "@/datamodel";
import type { ActiveSuspension } from "./activeSuspensions";

export const FULL_LINEUP_SIZE = 7;

/**
 * Prefer an already-saved lineup for the current half; otherwise use the
 * current on-court players (end-of-half state after substitutions).
 * Only rostered, non-excluded jersey numbers are kept.
 */
export function resolveInitialStartingSelection(
  savedStartingNumbers: number[],
  activePlayerNumbers: ReadonlySet<number>,
  rosterNumbers: ReadonlySet<number>,
  excludedNumbers: ReadonlySet<number> = new Set(),
  maxCount?: number,
): number[] {
  const preferred =
    savedStartingNumbers.length > 0
      ? savedStartingNumbers
      : Array.from(activePlayerNumbers);

  const eligible = preferred.filter(
    (number) => rosterNumbers.has(number) && !excludedNumbers.has(number),
  );
  const unique = Array.from(new Set(eligible));
  return maxCount === undefined
    ? unique
    : unique.slice(0, Math.max(0, maxCount));
}

export interface StartingLineupConstraints {
  excludedNumbers: Set<number>;
  eligiblePlayers: TeamPlayer[];
  targetCount: number;
  initialSelection: number[];
}

export function computeStartingLineupConstraints({
  players,
  currentStartingNumbers,
  activePlayerNumbers,
  activeSuspensions = [],
  disqualifiedPlayerNumbers = new Set<number>(),
}: {
  players: TeamPlayer[];
  currentStartingNumbers: number[];
  activePlayerNumbers: ReadonlySet<number>;
  activeSuspensions?: ActiveSuspension[];
  disqualifiedPlayerNumbers?: ReadonlySet<number>;
}): StartingLineupConstraints {
  const excludedNumbers = new Set<number>(disqualifiedPlayerNumbers);
  for (const suspension of activeSuspensions) {
    excludedNumbers.add(suspension.offender);
    excludedNumbers.add(suspension.servedBy);
  }

  const eligiblePlayers = players.filter(
    (player) => !excludedNumbers.has(player.number),
  );
  const targetCount = Math.max(
    0,
    Math.min(
      FULL_LINEUP_SIZE - activeSuspensions.length,
      eligiblePlayers.length,
    ),
  );
  const initialSelection = resolveInitialStartingSelection(
    currentStartingNumbers,
    activePlayerNumbers,
    new Set(players.map((player) => player.number)),
    excludedNumbers,
    targetCount,
  );

  return {
    excludedNumbers,
    eligiblePlayers,
    targetCount,
    initialSelection,
  };
}

export function toggleStartingSelection(
  selected: number[],
  playerNumber: number,
  targetCount: number,
  disqualifiedPlayerNumbers: ReadonlySet<number> = new Set(),
): number[] {
  if (selected.includes(playerNumber)) {
    return selected.filter((n) => n !== playerNumber);
  }
  if (
    selected.length >= targetCount ||
    disqualifiedPlayerNumbers.has(playerNumber)
  ) {
    return selected;
  }
  return [...selected, playerNumber];
}

export function isStartingTileDisabled({
  playerNumber,
  selected,
  targetCount,
  disqualifiedPlayerNumbers = new Set(),
  isSaving = false,
}: {
  playerNumber: number;
  selected: number[];
  targetCount: number;
  disqualifiedPlayerNumbers?: ReadonlySet<number>;
  isSaving?: boolean;
}): boolean {
  if (isSaving) {
    return true;
  }
  const isSelected = selected.includes(playerNumber);
  if (isSelected) {
    return false;
  }
  return (
    disqualifiedPlayerNumbers.has(playerNumber) ||
    selected.length >= targetCount
  );
}

export function formatStartingLineupStatus(
  selectedCount: number,
  targetCount: number,
  activeSuspensionCount: number,
  disqualifiedCount = 0,
): string {
  const parts = [`${selectedCount} of ${targetCount}`];
  if (activeSuspensionCount > 0) {
    parts.push(
      `${activeSuspensionCount} active 2 min ${activeSuspensionCount === 1 ? "suspension" : "suspensions"}`,
    );
  }
  if (disqualifiedCount > 0) {
    parts.push(`${disqualifiedCount} disqualified`);
  }
  return parts.join(" · ");
}
