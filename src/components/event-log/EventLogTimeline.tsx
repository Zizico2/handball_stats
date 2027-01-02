import { ListItem } from "@astryxdesign/core/List";
import { Stack } from "@astryxdesign/core/Stack";
import { buildEventTimeline } from "@/components/event-log/buildEventTimeline";
import { EventLogCard } from "@/components/event-log/EventLogCard";
import { StartingLineupCard } from "@/components/event-log/StartingLineupCard";
import type { ClientId, GameEvent, GameLineup, PlayerEvent } from "@/datamodel";
import { isPlayerGameEvent } from "@/datamodel";
import { formatMatchTime } from "@/lib/display/formatMatchTime";
import { formatHalfLabel } from "./eventDisplay";

interface EventLogTimelineProps {
  events: readonly GameEvent[];
  lineups?: readonly GameLineup[];
  getPlayerLabel: (playerId: ClientId) => string;
  editDisabled?: boolean;
  onEditEvent?: (event: PlayerEvent) => void;
}

export function EventLogTimeline({
  events,
  lineups = [],
  getPlayerLabel,
  editDisabled = false,
  onEditEvent,
}: EventLogTimelineProps) {
  const sortedItems = buildEventTimeline(events, lineups);

  if (sortedItems.length === 0) {
    return <p>No events recorded yet.</p>;
  }

  return (
    <Stack gap={2}>
      {sortedItems.map((item) => {
        if (item.type === "startingLineup" && item.startingPlayerIds) {
          return (
            <StartingLineupCard
              key={item.id}
              getPlayerLabel={getPlayerLabel}
              half={item.half}
              startingPlayerIds={item.startingPlayerIds}
            />
          );
        }

        const event = item.event;
        if (!event) return null;

        if (!isPlayerGameEvent(event)) {
          const label =
            event.eventType === "opponentGoal"
              ? "Opponent goal"
              : `${event.team === "us" ? "Us" : "Opponent"} ${event.scoreDelta === 1 ? "+1" : "−1"} adjustment`;
          return (
            <ListItem
              key={event.id}
              label={`${label} · ${formatHalfLabel(event.half)}`}
              description={
                event.eventType === "scoreAdjustment"
                  ? (event.note ?? undefined)
                  : undefined
              }
              startContent={
                <strong>{formatMatchTime(event.elapsedSeconds)}</strong>
              }
            />
          );
        }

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
