import type { PlayerEvent, PlayerEventDraft } from "@/datamodel";

export type DisqualificationEvent = Pick<PlayerEvent, "eventType" | "player">;
export type DisqualificationCheckableEvent = PlayerEvent | PlayerEventDraft;

export function getDisqualifiedPlayers(
  events: readonly DisqualificationEvent[],
): Set<number> {
  const disqualified = new Set<number>();
  for (const event of events) {
    if (event.eventType === "redCard") {
      disqualified.add(event.player);
    }
  }
  return disqualified;
}

/**
 * Returns the disqualified player involved in `event`, or `null` if allowed.
 * `twoMinuteSuspensionEnded` is exempt so an earlier active suspension for a
 * player who was subsequently red-carded can still be ended cleanly.
 */
export function getDisqualifiedParticipant(
  event: DisqualificationCheckableEvent,
  disqualifiedPlayerNumbers: ReadonlySet<number>,
): number | null {
  if (
    disqualifiedPlayerNumbers.size === 0 ||
    event.eventType === "twoMinuteSuspensionEnded"
  ) {
    return null;
  }
  if (disqualifiedPlayerNumbers.has(event.player)) {
    return event.player;
  }
  if (
    event.eventType === "substitution" &&
    disqualifiedPlayerNumbers.has(event.event.playerIn)
  ) {
    return event.event.playerIn;
  }
  if (
    event.eventType === "twoMinuteSuspension" &&
    disqualifiedPlayerNumbers.has(event.event.servedBy)
  ) {
    return event.event.servedBy;
  }
  return null;
}

export function formatDisqualifiedPlayerMessage(player: number): string {
  return `Player #${player} is disqualified with a red card`;
}
