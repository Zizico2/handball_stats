import { ListItem } from "@astryxdesign/core/List";
import { formatHalfLabel } from "@/components/event-log/eventDisplay";
import type { ClientId, PlayerEvent } from "@/datamodel";
import { eventLabels } from "@/lib/display/eventLabels";
import { formatMatchTime } from "@/lib/display/formatMatchTime";

interface EventLogCardProps {
  event: PlayerEvent;
  getPlayerLabel: (number: number, playerId?: ClientId | null) => string;
}

export function EventLogCard({ event, getPlayerLabel }: EventLogCardProps) {
  const words = (s: string) =>
    s.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  const result =
    event.eventType === "shot"
      ? [
          event.event.goal ? "Goal" : "No goal",
          words(event.event.position),
          words(event.event.direction),
          event.event.aim && words(event.event.aim),
        ]
          .filter(Boolean)
          .join(" · ")
      : event.eventType === "substitution"
        ? `In ${getPlayerLabel(event.event.playerIn, event.event.playerInId)}`
        : event.eventType === "twoMinuteSuspension"
          ? `Served by ${getPlayerLabel(event.event.servedBy, event.event.servedById)}`
          : "";
  return (
    <ListItem
      startContent={<strong>{formatMatchTime(event.ellapsed_seconds)}</strong>}
      label={
        <span>{`${getPlayerLabel(event.player, event.playerId)} · ${event.eventType === "startingPlayer" ? "Starting lineup" : eventLabels[event.eventType]}`}</span>
      }
      description={
        <small>
          {[formatHalfLabel(event.half), result].filter(Boolean).join(" · ")}
        </small>
      }
    />
  );
}
