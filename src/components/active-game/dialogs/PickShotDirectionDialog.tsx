import { Grid } from "@astryxdesign/core/Grid";
import { Stack } from "@astryxdesign/core/Stack";
import { Action as Button } from "@/components/ui/Court";
import { shotAimSchema } from "@/datamodel";
import type { ShotTargetPick } from "@/event_form_fsm";
import {
  SHOT_AIM_LABELS,
  SHOT_OUTCOME_LABELS,
} from "@/lib/display/eventLabels";

interface PickShotDirectionDialogProps {
  open: boolean;
  onPick: (pick: ShotTargetPick | null) => void;
}

export function PickShotDirectionDialog({
  open,
  onPick,
}: PickShotDirectionDialogProps) {
  if (!open) return null;
  return (
    <Stack gap={2}>
      <h3>Shot target</h3>
      <Grid columns={3} gap={1}>
        {shotAimSchema.options.map((aim) => (
          <Button
            key={aim}
            tile
            aria-label={SHOT_AIM_LABELS[aim]}
            onClick={() => onPick({ onTarget: true, aim })}
          >
            {SHOT_AIM_LABELS[aim]}
          </Button>
        ))}
      </Grid>
      <Grid columns={3} gap={1}>
        {(["missed", "blocked", "post"] as const).map((outcome) => (
          <Button
            tile
            key={outcome}
            onClick={() => onPick({ onTarget: false, outcome })}
          >
            {SHOT_OUTCOME_LABELS[outcome]}
          </Button>
        ))}
      </Grid>
    </Stack>
  );
}
