import { comparePlayerEventOrder } from "@/components/active-game/utils/playerEventOrder";
import type { ClientId, GameEvent, GameLineup, MatchHalf } from "@/datamodel";

export interface TimelineItem {
  type: "event" | "startingLineup";
  id: string;
  half: MatchHalf;
  elapsedSeconds: number;
  event?: GameEvent;
  startingPlayerIds?: ClientId[];
}

export function buildEventTimeline(
  events: readonly GameEvent[],
  lineups: readonly GameLineup[] = [],
): TimelineItem[] {
  const items: TimelineItem[] = [];

  for (const event of events) {
    items.push({
      type: "event",
      id: `event-${event.id}`,
      half: event.half,
      elapsedSeconds: event.elapsedSeconds,
      event,
    });
  }

  for (const lineup of lineups) {
    if (lineup.playerIds.length > 0) {
      items.push({
        type: "startingLineup",
        id: `starting-${lineup.half}`,
        half: lineup.half,
        elapsedSeconds: 0,
        startingPlayerIds: lineup.playerIds,
      });
    }
  }

  return [...items].sort((a, b) => {
    if (a.half === "secondHalf" && b.half === "firstHalf") return -1;
    if (a.half === "firstHalf" && b.half === "secondHalf") return 1;

    if (b.elapsedSeconds !== a.elapsedSeconds) {
      return b.elapsedSeconds - a.elapsedSeconds;
    }

    if (a.type === "startingLineup" && b.type !== "startingLineup") return 1;
    if (a.type !== "startingLineup" && b.type === "startingLineup") return -1;

    if (a.event && b.event) {
      return comparePlayerEventOrder(b.event, a.event);
    }
    return 0;
  });
}
