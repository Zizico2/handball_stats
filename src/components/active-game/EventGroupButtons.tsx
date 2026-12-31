import { Grid } from "@astryxdesign/core/Grid";
import { Stack } from "@astryxdesign/core/Stack";
import {
  ArrowLeftRight,
  Bolt,
  Shield,
  Target,
  TriangleAlert,
} from "lucide-react";
import { Action as Button } from "@/components/ui/Court";
import type { EventGroup } from "@/datamodel";

interface EventGroupButtonsProps {
  onQuickGoal: () => void;
  onRecordEvent: (group: EventGroup) => void;
  disabled: boolean;
}

export function EventGroupButtons({
  onQuickGoal,
  onRecordEvent,
  disabled,
}: EventGroupButtonsProps) {
  return (
    <Stack gap={2}>
      <Grid columns={2} gap={2}>
        <Button
          tile
          variant="primary"
          aria-label="Quick goal"
          icon={<Target size={19} />}
          isDisabled={disabled}
          onClick={onQuickGoal}
        >
          Goal
        </Button>
        <Button
          tile
          variant="secondary"
          icon={<ArrowLeftRight size={19} />}
          isDisabled={disabled}
          onClick={() => onRecordEvent("substitution")}
        >
          Substitution
        </Button>
      </Grid>
      <Grid columns={3} gap={2}>
        {(
          [
            ["attack", "Attack", Bolt],
            ["defense", "Defense", Shield],
            ["sanction", "Sanction", TriangleAlert],
          ] as const
        ).map(([group, label, Icon]) => (
          <Button
            key={group}
            tile
            variant="secondary"
            icon={<Icon size={17} />}
            isDisabled={disabled}
            onClick={() => onRecordEvent(group)}
          >
            {label}
          </Button>
        ))}
      </Grid>
    </Stack>
  );
}
