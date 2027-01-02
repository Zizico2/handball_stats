import type {
  ClientId,
  GameEvent,
  PatchPlayerEventBody,
  PlayerEvent,
  PlayerEventDraft,
} from "@/datamodel";
import { isPlayerGameEvent } from "@/datamodel";

export const DISQUALIFICATION_SUSPENSION_COUNT = 3;

export type DisqualificationEvent =
  | GameEvent
  | Pick<PlayerEvent, "eventType" | "playerId">;

/**
 * Derives players disqualified for the rest of the match — either via a direct
 * red card or by accumulating 3 two-minute suspensions (IHF 16:6a).
 */
export function getDisqualifiedPlayerIds(
  events: readonly DisqualificationEvent[],
): Set<ClientId> {
  const disqualified = new Set<ClientId>();
  const suspensionCounts = new Map<ClientId, number>();
  for (const event of events) {
    if (!("playerId" in event)) continue;
    if (event.eventType === "redCard") {
      disqualified.add(event.playerId);
    } else if (event.eventType === "twoMinuteSuspension") {
      const count = (suspensionCounts.get(event.playerId) ?? 0) + 1;
      suspensionCounts.set(event.playerId, count);
      if (count >= DISQUALIFICATION_SUSPENSION_COUNT) {
        disqualified.add(event.playerId);
      }
    }
  }
  return disqualified;
}

/**
 * Returns the disqualified player ID involved in `event`, or `null` if allowed.
 * `twoMinuteSuspensionEnded` is exempt so an earlier active suspension for a
 * player who was subsequently disqualified can still be ended cleanly.
 */
export function getDisqualifiedParticipantId(
  event: GameEvent | PatchPlayerEventBody,
  disqualifiedPlayerIds: ReadonlySet<ClientId>,
): ClientId | null {
  if (disqualifiedPlayerIds.size === 0) {
    return null;
  }
  if (!("playerId" in event) || !isPlayerGameEvent(event as GameEvent)) {
    // Score events have no playerId; PatchPlayerEventBody always has playerId.
    if (!("playerId" in event)) return null;
  }
  if (event.eventType === "twoMinuteSuspensionEnded") {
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
