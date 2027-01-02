import { ListSelectionModal } from "@/components/ui/ListSelectionModal";
import type { EventGroup, EventType } from "@/datamodel";
import { eventGroupFor, playerEventDraftSchema } from "@/datamodel";
import { eventLabels } from "@/lib/display/eventLabels";

const EVENT_GROUP_TITLES: Record<EventGroup, string> = {
  attack: "Pick Attack Event Type",
  defense: "Pick Defense Event Type",
  sanction: "Pick Sanction Event Type",
  substitution: "Pick Substitution Event Type",
};

interface PickEventTypeDialogProps {
  disabledEventTypes?: ReadonlySet<EventType>;
  group: EventGroup;
  open: boolean;
  onPickEventType: (eventType: EventType | null) => void;
}

export function PickEventTypeDialog({
  disabledEventTypes = new Set(),
  group,
  open,
  onPickEventType,
}: PickEventTypeDialogProps) {
  return (
    <ListSelectionModal
      isOpen={open}
      options={playerEventDraftSchema.options
        .filter((option) => {
          const value = option.shape.eventType.value;
          return eventGroupFor(value) === group && group !== "substitution";
        })
        .map((option) => {
          const value = option.shape.eventType.value;
          return {
            text: eventLabels[value],
            key: value,
            value,
            disabled: disabledEventTypes.has(value),
          };
        })}
      title={EVENT_GROUP_TITLES[group]}
      onPickOption={onPickEventType}
    />
  );
}
