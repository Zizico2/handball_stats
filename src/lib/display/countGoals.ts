import type { GameEvent } from "@/datamodel";

export function countGoals(events: readonly GameEvent[]): number {
  return events.filter(
    (event) => event.eventType === "shot" && event.event.outcome === "goal",
  ).length;
}
