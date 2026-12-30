import type { ClientId } from "@/datamodel";

/**
 * Prefer an already-saved lineup for the current half; otherwise use the
 * current on-court players (end-of-half state after substitutions).
 * Only eligible rostered players are kept.
 */
export function resolveInitialStartingSelection(
  savedStartingIds: ClientId[],
  activePlayerIds: ReadonlySet<ClientId>,
  rosterIds: ReadonlySet<ClientId>,
  disqualifiedPlayerIds: ReadonlySet<ClientId> = new Set(),
): ClientId[] {
  const preferred =
    savedStartingIds.length > 0
      ? savedStartingIds
      : Array.from(activePlayerIds);

  return preferred.filter(
    (id) => rosterIds.has(id) && !disqualifiedPlayerIds.has(id),
  );
}
