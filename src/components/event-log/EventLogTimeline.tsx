import { Stack } from "@astryxdesign/core/Stack";
import { buildEventTimeline } from "@/components/event-log/buildEventTimeline";
import { EventLogCard } from "@/components/event-log/EventLogCard";
import { StartingLineupCard } from "@/components/event-log/StartingLineupCard";
import type { ClientId, PlayerEvent } from "@/datamodel";

interface EventLogTimelineProps {
  events: PlayerEvent[];
  getPlayerLabel: (number: number, playerId?: ClientId | null) => string;
}

export function EventLogTimeline({
  events,
  getPlayerLabel,
}: EventLogTimelineProps) {
  const sortedItems = buildEventTimeline(events);

  if (sortedItems.length === 0) {
    return <p>No events recorded yet.</p>;
  }

  return (
    <Stack gap={2}>
      {sortedItems.map((item) => {
        if (item.type === "startingLineup" && item.startingPlayers) {
          return (
            <StartingLineupCard
              key={item.id}
              getPlayerLabel={getPlayerLabel}
              half={item.half}
              startingPlayers={item.startingPlayers}
            />
          );
        }

        const event = item.event;
        if (!event) return null;

        return (
          <EventLogCard
            key={event.id}
            event={event}
            getPlayerLabel={getPlayerLabel}
          />
        );
      })}
    </Stack>
  );
}
