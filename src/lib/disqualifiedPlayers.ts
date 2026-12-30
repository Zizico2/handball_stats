import type { ClientId, PlayerEvent, PlayerEventDraft } from "@/datamodel";

export type DisqualificationEvent = Pick<PlayerEvent, "eventType" | "playerId">;

export function getDisqualifiedPlayerIds(
  events: readonly DisqualificationEvent[],
): Set<ClientId> {
  const disqualified = new Set<ClientId>();
  for (const event of events) {
    if (event.eventType === "redCard") {
      disqualified.add(event.playerId);
    }
  }
  return disqualified;
}

/**
 * Returns the disqualified player ID involved in `event`, or `null` if allowed.
 * `twoMinuteSuspensionEnded` is exempt so an earlier active suspension for a
 * player who was subsequently red-carded can still be ended cleanly.
 */
export function getDisqualifiedParticipantId(
  event: PlayerEvent,
  disqualifiedPlayerIds: ReadonlySet<ClientId>,
): ClientId | null {
  if (
    disqualifiedPlayerIds.size === 0 ||
    event.eventType === "twoMinuteSuspensionEnded"
  ) {
    return null;
  }
  if (disqualifiedPlayerIds.has(event.playerId)) {
    return event.playerId;
  }
  if (
    event.eventType === "substitution" &&
    disqualifiedPlayerIds.has(event.event.playerInId)
  ) {
    return event.event.playerInId;
  }
  if (
    event.eventType === "twoMinuteSuspension" &&
    disqualifiedPlayerIds.has(event.event.servedById)
  ) {
    return event.event.servedById;
  }
  return null;
}

/**
 * Voice drafts identify players by spoken jersey number before translation to
 * stable player IDs.
 */
export function getDisqualifiedDraftParticipant(
  draft: PlayerEventDraft,
  disqualifiedPlayerNumbers: ReadonlySet<number>,
): number | null {
  if (
    disqualifiedPlayerNumbers.size === 0 ||
    draft.eventType === "twoMinuteSuspensionEnded"
  ) {
    return null;
  }
  if (disqualifiedPlayerNumbers.has(draft.player)) {
    return draft.player;
  }
  if (
    draft.eventType === "substitution" &&
    disqualifiedPlayerNumbers.has(draft.event.playerIn)
  ) {
    return draft.event.playerIn;
  }
  if (
    draft.eventType === "twoMinuteSuspension" &&
    disqualifiedPlayerNumbers.has(draft.event.servedBy)
  ) {
    return draft.event.servedBy;
  }
  return null;
}

export function formatDisqualifiedPlayerMessage(player: number): string {
  return `Player #${player} is disqualified with a red card`;
}
