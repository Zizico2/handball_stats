import { Grid } from "@astryxdesign/core/Grid";
import { ArrowLeftRight, Bolt, Shield, TriangleAlert } from "lucide-react";
import { Action as Button } from "@/components/ui/Court";
import type { EventGroup } from "@/datamodel";

interface EventGroupButtonsProps {
  onRecordEvent: (group: EventGroup) => void;
  disabled: boolean;
}

export function EventGroupButtons({
  onRecordEvent,
  disabled,
}: EventGroupButtonsProps) {
  return (
    <Grid columns={2} gap={2}>
      {(
        [
          ["attack", "Attack", Bolt],
          ["defense", "Defense", Shield],
          ["sanction", "Sanction", TriangleAlert],
          ["substitution", "Substitution", ArrowLeftRight],
        ] as const
      ).map(([group, label, Icon]) => (
        <Button
          key={group}
          tile
          variant="secondary"
          icon={<Icon size={19} />}
          isDisabled={disabled}
          onClick={() => onRecordEvent(group)}
        >
          {label}
        </Button>
      ))}
    </Grid>
  );
}
