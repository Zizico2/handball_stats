import { ListItem } from "@astryxdesign/core/List";
import { Stack } from "@astryxdesign/core/Stack";
import { buildEventTimeline } from "@/components/event-log/buildEventTimeline";
import { EventLogCard } from "@/components/event-log/EventLogCard";
import { StartingLineupCard } from "@/components/event-log/StartingLineupCard";
import type { ClientId, MatchEvent, PlayerEvent } from "@/datamodel";
import { formatMatchTime } from "@/lib/display/formatMatchTime";
import { formatHalfLabel } from "./eventDisplay";

interface EventLogTimelineProps {
  matchEvents?: MatchEvent[];
  events: PlayerEvent[];
  getPlayerLabel: (playerId: ClientId) => string;
  editDisabled?: boolean;
  onEditEvent?: (event: PlayerEvent) => void;
}

export function EventLogTimeline({
  matchEvents,
  events,
  getPlayerLabel,
  editDisabled = false,
  onEditEvent,
}: EventLogTimelineProps) {
  const sortedItems = buildEventTimeline(events, matchEvents);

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

        if (item.matchEvent) {
          const e = item.matchEvent;
          const label =
            e.eventType === "opponentGoal"
              ? "Opponent goal"
              : `${e.team === "us" ? "Us" : "Opponent"} ${e.scoreDelta === 1 ? "+1" : "−1"} adjustment`;
          return (
            <ListItem
              key={item.id}
              label={`${label} · ${formatHalfLabel(e.half)}`}
              description={e.note}
              startContent={
                <strong>{formatMatchTime(e.ellapsed_seconds)}</strong>
              }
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
            editDisabled={editDisabled}
            onEditEvent={onEditEvent}
          />
        );
      })}
    </Stack>
  );
}
