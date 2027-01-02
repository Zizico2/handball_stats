import { ListItem } from "@astryxdesign/core/List";
import { Token } from "@astryxdesign/core/Token";
import { Pencil } from "lucide-react";
import { isEditablePlayerEvent } from "@/components/active-game/dialogs/EditEventDialog";
import { formatHalfLabel } from "@/components/event-log/eventDisplay";
import type { ClientId, PlayerEvent } from "@/datamodel";
import {
  eventLabels,
  SHOT_AIM_LABELS,
  SHOT_OUTCOME_LABELS,
  SHOT_SITUATION_LABELS,
  SHOT_ZONE_LABELS,
} from "@/lib/display/eventLabels";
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
  const result =
    event.eventType === "shot"
      ? [
          SHOT_OUTCOME_LABELS[event.event.outcome],
          event.event.situation && event.event.situation !== "openPlay"
            ? SHOT_SITUATION_LABELS[event.event.situation]
            : null,
          event.event.zone ? SHOT_ZONE_LABELS[event.event.zone] : null,
          event.event.aim ? SHOT_AIM_LABELS[event.event.aim] : null,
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
    canEdit &&
    event.eventType === "shot" &&
    event.event.situation === null &&
    event.event.zone === null;

  return (
    <ListItem
      startContent={<strong>{formatMatchTime(event.elapsedSeconds)}</strong>}
      label={
        <span>{`${getPlayerLabel(event.playerId)} · ${eventLabels[event.eventType]}`}</span>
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
      isDisabled={canEdit && editDisabled}
      onClick={canEdit ? () => onEditEvent?.(event) : undefined}
    />
  );
}
