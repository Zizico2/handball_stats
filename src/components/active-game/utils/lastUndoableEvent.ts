import type { ClientId, PlayerEvent } from "@/datamodel";
import { comparePlayerEventOrder } from "./playerEventOrder";

export function getLastUndoableEvent(
  events: PlayerEvent[],
): PlayerEvent | null {
  let last: PlayerEvent | null = null;

  for (const event of events) {
    if (event.eventType === "startingPlayer") {
      continue;
    }
    if (last === null || comparePlayerEventOrder(event, last) > 0) {
      last = event;
    }
  }

  return last;
}

function formatEventTypeLabel(eventType: string): string {
  return eventType
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (c) => c.toUpperCase());
}

export function formatUndoEventLabel(
  event: PlayerEvent,
  getPlayerLabel: (playerId: ClientId) => string,
): string {
  if (event.eventType === "substitution") {
    return `${getPlayerLabel(event.playerId)} → ${getPlayerLabel(event.event.playerInId)}`;
  }

  if (event.eventType === "shot") {
    const result = event.event.goal ? "Goal" : "Miss";
    return `${getPlayerLabel(event.playerId)} — Shot (${result})`;
  }

  return `${getPlayerLabel(event.playerId)} — ${formatEventTypeLabel(event.eventType)}`;
}
