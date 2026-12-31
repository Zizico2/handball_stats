import { ListItem } from "@astryxdesign/core/List";
import { Token } from "@astryxdesign/core/Token";
import { Pencil } from "lucide-react";
import { isEditablePlayerEvent } from "@/components/active-game/dialogs/EditEventDialog";
import { formatHalfLabel } from "@/components/event-log/eventDisplay";
import type { ClientId, PlayerEvent } from "@/datamodel";
import { eventLabels } from "@/lib/display/eventLabels";
import { formatMatchTime } from "@/lib/display/formatMatchTime";

interface EventLogCardProps {
  event: PlayerEvent;
  getPlayerLabel: (playerId: ClientId) => string;
  editDisabled?: boolean;
  onEditEvent?: (event: PlayerEvent) => void;
}

export function EventLogCard({
  event,
  getPlayerLabel,
  editDisabled = false,
  onEditEvent,
}: EventLogCardProps) {
  const words = (s: string) =>
    s.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  const result =
    event.eventType === "shot"
      ? [
          event.event.goal ? "Goal" : "No goal",
          event.event.position ? words(event.event.position) : null,
          event.event.goal && event.event.position === null && !event.event.aim
            ? null
            : words(event.event.direction),
          event.event.aim && words(event.event.aim),
        ]
          .filter(Boolean)
          .join(" · ")
      : event.eventType === "substitution"
        ? `In ${getPlayerLabel(event.event.playerInId)}`
        : event.eventType === "twoMinuteSuspension"
          ? `Served by ${getPlayerLabel(event.event.servedById)}`
          : "";

  const canEdit = Boolean(onEditEvent && isEditablePlayerEvent(event));
  const needsShotDetails =
    canEdit && event.eventType === "shot" && event.event.position === null;

  return (
    <ListItem
      startContent={<strong>{formatMatchTime(event.ellapsed_seconds)}</strong>}
      label={
        <span>{`${getPlayerLabel(event.playerId)} · ${event.eventType === "startingPlayer" ? "Starting lineup" : eventLabels[event.eventType]}`}</span>
      }
      description={
        <small>
          {[formatHalfLabel(event.half), result].filter(Boolean).join(" · ")}
        </small>
      }
      endContent={
        needsShotDetails ? (
          <Token size="sm" label="+ Details" />
        ) : canEdit ? (
          <Pencil size={15} aria-hidden="true" />
        ) : undefined
      }
      isDisabled={canEdit ? editDisabled : false}
      onClick={canEdit && onEditEvent ? () => onEditEvent(event) : undefined}
    />
  );
}
