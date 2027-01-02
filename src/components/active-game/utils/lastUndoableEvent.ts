import type { ClientId, GameEvent, PlayerEvent } from "@/datamodel";
import { isPlayerGameEvent } from "@/datamodel";
import { eventLabels, SHOT_OUTCOME_LABELS } from "@/lib/display/eventLabels";
import { comparePlayerEventOrder } from "./playerEventOrder";

export function getLastUndoableEvent(
  events: readonly GameEvent[],
): PlayerEvent | null {
  let last: PlayerEvent | null = null;

  for (const event of events) {
    if (!isPlayerGameEvent(event)) {
      continue;
    }
    if (last === null || comparePlayerEventOrder(event, last) > 0) {
      last = event;
    }
  }

  return last;
}

export function formatUndoEventLabel(
  event: PlayerEvent,
  getPlayerLabel: (playerId: ClientId) => string,
): string {
  if (event.eventType === "substitution") {
    return `${getPlayerLabel(event.playerId)} → ${getPlayerLabel(event.event.playerInId)}`;
  }

  if (event.eventType === "shot") {
    const result = SHOT_OUTCOME_LABELS[event.event.outcome];
    return `${getPlayerLabel(event.playerId)} — Shot (${result})`;
  }

  return `${getPlayerLabel(event.playerId)} — ${eventLabels[event.eventType]}`;
}
