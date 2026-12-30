import type { ClientId, TeamPlayer } from "@/datamodel";
import type { ActiveSuspension } from "./activeSuspensions";

export const FULL_LINEUP_SIZE = 7;

/**
 * Prefer an already-saved lineup for the current half; otherwise use the
 * current on-court players (end-of-half state after substitutions).
 * Only eligible rostered players are kept.
 */
export function resolveInitialStartingSelection(
  savedStartingIds: ClientId[],
  activePlayerIds: ReadonlySet<ClientId>,
  rosterIds: ReadonlySet<ClientId>,
  excludedIds: ReadonlySet<ClientId> = new Set(),
  maxCount?: number,
): ClientId[] {
  const preferred =
    savedStartingIds.length > 0
      ? savedStartingIds
      : Array.from(activePlayerIds);

  const eligible = preferred.filter(
    (id) => rosterIds.has(id) && !excludedIds.has(id),
  );
  const unique = Array.from(new Set(eligible));
  return maxCount === undefined
    ? unique
    : unique.slice(0, Math.max(0, maxCount));
}

export interface StartingLineupConstraints {
  excludedIds: Set<ClientId>;
  eligiblePlayers: TeamPlayer[];
  targetCount: number;
  initialSelection: ClientId[];
}

export function computeStartingLineupConstraints({
  players,
  currentStartingIds,
  activePlayerIds,
  activeSuspensions = [],
  disqualifiedPlayerIds = new Set<ClientId>(),
}: {
  players: TeamPlayer[];
  currentStartingIds: ClientId[];
  activePlayerIds: ReadonlySet<ClientId>;
  activeSuspensions?: ActiveSuspension[];
  disqualifiedPlayerIds?: ReadonlySet<ClientId>;
}): StartingLineupConstraints {
  const excludedIds = new Set<ClientId>(disqualifiedPlayerIds);
  for (const suspension of activeSuspensions) {
    excludedIds.add(suspension.offenderId);
    excludedIds.add(suspension.servedById);
  }

  const eligiblePlayers = players.filter(
    (player) => !excludedIds.has(player.id),
  );
  const targetCount = Math.max(
    0,
    Math.min(
      FULL_LINEUP_SIZE - activeSuspensions.length,
      eligiblePlayers.length,
    ),
  );
  const initialSelection = resolveInitialStartingSelection(
    currentStartingIds,
    activePlayerIds,
    new Set(players.map((player) => player.id)),
    excludedIds,
    targetCount,
  );

  return {
    excludedIds,
    eligiblePlayers,
    targetCount,
    initialSelection,
  };
}

export function toggleStartingSelection(
  selected: ClientId[],
  playerId: ClientId,
  targetCount: number,
  disqualifiedPlayerIds: ReadonlySet<ClientId> = new Set(),
): ClientId[] {
  if (selected.includes(playerId)) {
    return selected.filter((id) => id !== playerId);
  }
  if (selected.length >= targetCount || disqualifiedPlayerIds.has(playerId)) {
    return selected;
  }
  return [...selected, playerId];
}

export function isStartingTileDisabled({
  playerId,
  selected,
  targetCount,
  disqualifiedPlayerIds = new Set(),
  isSaving = false,
}: {
  playerId: ClientId;
  selected: ClientId[];
  targetCount: number;
  disqualifiedPlayerIds?: ReadonlySet<ClientId>;
  isSaving?: boolean;
}): boolean {
  if (isSaving) {
    return true;
  }
  const isSelected = selected.includes(playerId);
  if (isSelected) {
    return false;
  }
  return disqualifiedPlayerIds.has(playerId) || selected.length >= targetCount;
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
