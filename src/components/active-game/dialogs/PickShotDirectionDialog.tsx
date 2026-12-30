import { Grid } from "@astryxdesign/core/Grid";
import { Stack } from "@astryxdesign/core/Stack";
import { Action as Button } from "@/components/ui/Court";
import type { ShotAim, ShotDirectionFields } from "@/datamodel";
import { shotAimSchema } from "@/datamodel";

const SHOT_AIM_LABELS: Record<ShotAim, string> = {
  TopLeft: "Top left",
  TopCenter: "Top center",
  TopRight: "Top right",
  MiddleLeft: "Middle left",
  MiddleCenter: "Middle center",
  MiddleRight: "Middle right",
  BottomLeft: "Bottom left",
  BottomCenter: "Bottom center",
  BottomRight: "Bottom right",
};

interface PickShotDirectionDialogProps {
  open: boolean;
  onPick: (pick: ShotDirectionFields | null) => void;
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
            onClick={() => onPick({ direction: "OnTarget", aim })}
          >
            {SHOT_AIM_LABELS[aim]}
          </Button>
        ))}
      </Grid>
      {(["OffTarget", "Blocked", "Post"] as const).map((direction) => (
        <Button tile key={direction} onClick={() => onPick({ direction })}>
          {direction === "OffTarget" ? "Off target" : direction}
        </Button>
      ))}
    </Stack>
  );
}
