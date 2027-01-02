import { Grid } from "@astryxdesign/core/Grid";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Action as Button } from "@/components/ui/Court";
import type { ShotSituation, ShotZone } from "@/datamodel";
import type { ShotOriginPick } from "@/event_form_fsm";
import {
  SHOT_SITUATION_LABELS,
  SHOT_ZONE_LABELS,
} from "@/lib/display/eventLabels";

const COURT_ZONES: Exclude<ShotZone, "unknown">[] = [
  "9m",
  "6m",
  "penetration",
  "leftWing",
  "rightWing",
  "pivot",
];

const SPECIAL_SITUATIONS: Exclude<ShotSituation, "openPlay">[] = [
  "fastBreak",
  "sevenMeter",
  "freeThrow",
  "throwIn",
  "emptyNet",
];

interface PickShotPositionDialogProps {
  open: boolean;
  onPickOrigin: (origin: ShotOriginPick) => void;
}

export function PickShotPositionDialog({
  open,
  onPickOrigin,
}: PickShotPositionDialogProps) {
  if (!open) return null;
  return (
    <Stack gap={3}>
      <h3>Pick Shot Origin</h3>
      <Stack gap={1.5}>
        <Text type="label" weight="semibold">
          Open play zone
        </Text>
        <Grid columns={2} gap={1.5}>
          {COURT_ZONES.map((zone) => (
            <Button
              key={zone}
              tile
              onClick={() => onPickOrigin({ situation: "openPlay", zone })}
            >
              {SHOT_ZONE_LABELS[zone]}
            </Button>
          ))}
        </Grid>
      </Stack>
      <Stack gap={1.5}>
        <Text type="label" weight="semibold">
          Fast break &amp; set pieces
        </Text>
        <Grid columns={2} gap={1.5}>
          {SPECIAL_SITUATIONS.map((situation) => (
            <Button
              key={situation}
              tile
              onClick={() => onPickOrigin({ situation, zone: null })}
            >
              {SHOT_SITUATION_LABELS[situation]}
            </Button>
          ))}
        </Grid>
      </Stack>
      <Grid columns={2} gap={1.5}>
        <Button
          variant="ghost"
          onClick={() => onPickOrigin({ situation: null, zone: "unknown" })}
        >
          Unknown
        </Button>
        <Button
          variant="ghost"
          onClick={() => onPickOrigin({ situation: null, zone: null })}
        >
          Skip
        </Button>
      </Grid>
    </Stack>
  );
}
