"use client";

import { Grid } from "@astryxdesign/core/Grid";
import { Stack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import {
  ArrowLeftRight,
  Bolt,
  CircleAlert,
  Shield,
  Target,
  TriangleAlert,
} from "lucide-react";
import { Action as Button, Picker } from "@/components/ui/Court";
import type { ClientId, EventStamp, TeamPlayer } from "@/datamodel";
import { formatMatchTime } from "@/lib/display/formatMatchTime";

export type PlayerQuickAction =
  | { kind: "quickGoal" }
  | { kind: "detailedShot" }
  | { kind: "subOut" }
  | { kind: "twoMinuteSuspension" }
  | { kind: "lostBall" }
  | { kind: "moreAttack" }
  | { kind: "moreDefense" };

interface PlayerQuickActionDialogProps {
  open: boolean;
  player: TeamPlayer | null;
  stamp: EventStamp | null;
  canSubOut: boolean;
  disabled: boolean;
  onAction: (playerId: ClientId, action: PlayerQuickAction) => void;
  onClose: () => void;
}

export function PlayerQuickActionDialog({
  open,
  player,
  stamp,
  canSubOut,
  disabled,
  onAction,
  onClose,
}: PlayerQuickActionDialogProps) {
  if (!open || !player || !stamp) return null;

  return (
    <Picker
      isOpen={open}
      onClose={onClose}
      title={`#${player.number} ${player.name}`}
    >
      <Text type="supporting">
        Timestamp captured at {formatMatchTime(stamp.ellapsed_seconds)}
      </Text>
      <Stack gap={2}>
        <Button
          tile
          variant="primary"
          icon={<Target size={19} />}
          isDisabled={disabled}
          onClick={() => onAction(player.id, { kind: "quickGoal" })}
        >
          Goal
        </Button>
        <Grid columns={2} gap={2}>
          <Button
            tile
            variant="secondary"
            icon={<Bolt size={18} />}
            isDisabled={disabled}
            onClick={() => onAction(player.id, { kind: "detailedShot" })}
          >
            Detailed shot
          </Button>
          <Button
            tile
            variant="secondary"
            icon={<ArrowLeftRight size={18} />}
            isDisabled={disabled || !canSubOut}
            onClick={() => onAction(player.id, { kind: "subOut" })}
          >
            Sub out
          </Button>
          <Button
            tile
            variant="secondary"
            icon={<TriangleAlert size={18} />}
            isDisabled={disabled}
            onClick={() => onAction(player.id, { kind: "twoMinuteSuspension" })}
          >
            2 min
          </Button>
          <Button
            tile
            variant="secondary"
            icon={<CircleAlert size={18} />}
            isDisabled={disabled}
            onClick={() => onAction(player.id, { kind: "lostBall" })}
          >
            Lost ball
          </Button>
          <Button
            tile
            variant="secondary"
            icon={<Bolt size={18} />}
            isDisabled={disabled}
            onClick={() => onAction(player.id, { kind: "moreAttack" })}
          >
            More attack
          </Button>
          <Button
            tile
            variant="secondary"
            icon={<Shield size={18} />}
            isDisabled={disabled}
            onClick={() => onAction(player.id, { kind: "moreDefense" })}
          >
            More defense
          </Button>
        </Grid>
      </Stack>
    </Picker>
  );
}
