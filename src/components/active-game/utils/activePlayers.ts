import type { ClientId, PlayerEvent } from "@/datamodel";
import { comparePlayerEventOrder } from "./playerEventOrder";

export function getActivePlayers(events: PlayerEvent[]): Set<ClientId> {
  const active = new Set<ClientId>();
  const disqualified = new Set<ClientId>();
  const sorted = [...events].sort(comparePlayerEventOrder);
  let clearedForSecondHalf = false;

  for (const event of sorted) {
    if (event.eventType === "redCard") {
      disqualified.add(event.playerId);
      active.delete(event.playerId);
    } else if (event.eventType === "startingPlayer") {
      if (event.half === "secondHalf" && !clearedForSecondHalf) {
        active.clear();
        clearedForSecondHalf = true;
      }
      if (!disqualified.has(event.playerId)) {
        active.add(event.playerId);
      }
    } else if (event.eventType === "substitution") {
      active.delete(event.playerId);
      if (!disqualified.has(event.event.playerInId)) {
        active.add(event.event.playerInId);
      }
    }
  }

  return active;
}
