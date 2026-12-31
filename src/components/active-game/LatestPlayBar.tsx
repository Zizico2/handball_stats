"use client";

import { Stack, StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import {
  borderVars,
  colorVars,
  radiusVars,
} from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { RotateCcw } from "lucide-react";
import { isEditablePlayerEvent } from "@/components/active-game/dialogs/EditEventDialog";
import { Action as Button } from "@/components/ui/Court";
import type { ClientId, PlayerEvent } from "@/datamodel";
import { eventLabels } from "@/lib/display/eventLabels";
import { formatMatchTime } from "@/lib/display/formatMatchTime";

const styles = stylex.create({
  strip: {
    backgroundColor: colorVars["--color-background-card"],
    borderWidth: borderVars["--border-width"],
    borderStyle: "solid",
    borderColor: colorVars["--color-border"],
    borderRadius: radiusVars["--radius-element"],
    paddingBlock: 6,
    paddingInline: 10,
  },
  time: {
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  compactButton: {
    minHeight: 44,
    whiteSpace: "nowrap",
    paddingInline: 10,
  },
});

function formatLatestPlayParts(
  event: PlayerEvent,
  getPlayerLabel: (playerId: ClientId) => string,
): { title: string; detail: string; summary: string } {
  const player = getPlayerLabel(event.playerId);
  let detail: string;
  if (event.eventType === "shot") {
    detail = event.event.goal
      ? "Goal"
      : event.event.direction === "OnTarget"
        ? "Saved"
        : event.event.direction === "OffTarget"
          ? "Off target"
          : event.event.direction;
  } else if (event.eventType === "substitution") {
    detail = `→ ${getPlayerLabel(event.event.playerInId)}`;
  } else if (event.eventType === "twoMinuteSuspension") {
    detail = "2 min";
  } else if (event.eventType === "twoMinuteSuspensionEnded") {
    detail = "Suspension ended";
  } else if (event.eventType === "startingPlayer") {
    detail = "Starting lineup";
  } else {
    detail = eventLabels[event.eventType];
  }
  return { title: player, detail, summary: `${player} · ${detail}` };
}

interface LatestPlayBarProps {
  latestEvent: PlayerEvent | null;
  undoneSummary: string | null;
  getPlayerLabel: (playerId: ClientId) => string;
  editDisabled: boolean;
  undoDisabled: boolean;
  redoDisabled: boolean;
  onEditEvent: (event: PlayerEvent) => void;
  onQuickUndo: (event: PlayerEvent) => void;
  onRedo: () => void;
}

export function LatestPlayBar({
  latestEvent,
  undoneSummary,
  getPlayerLabel,
  editDisabled,
  undoDisabled,
  redoDisabled,
  onEditEvent,
  onQuickUndo,
  onRedo,
}: LatestPlayBarProps) {
  if (undoneSummary) {
    return (
      <Stack
        direction="horizontal"
        align="center"
        justify="between"
        gap={2}
        xstyle={styles.strip}
        role="status"
        data-testid="latest-play-bar"
      >
        <StackItem size="fill">
          <Text type="label" maxLines={1}>
            {`Undid ${undoneSummary}`}
          </Text>
        </StackItem>
        <StackItem size="static">
          <Button
            size="sm"
            variant="primary"
            xstyle={styles.compactButton}
            isDisabled={redoDisabled}
            onClick={onRedo}
          >
            Redo
          </Button>
        </StackItem>
      </Stack>
    );
  }

  if (!latestEvent) {
    return null;
  }

  const canEdit = isEditablePlayerEvent(latestEvent);
  const needsShotDetails =
    canEdit &&
    latestEvent.eventType === "shot" &&
    latestEvent.event.position === null;
  const { title, detail, summary } = formatLatestPlayParts(
    latestEvent,
    getPlayerLabel,
  );

  return (
    <Stack
      direction="horizontal"
      align="center"
      justify="between"
      gap={2}
      xstyle={styles.strip}
      data-testid="latest-play-bar"
    >
      <StackItem size="fill">
        <Stack gap={0}>
          <Text type="label" weight="semibold" maxLines={1}>
            {title}
          </Text>
          <Text type="supporting" maxLines={1} xstyle={styles.time}>
            {`${formatMatchTime(latestEvent.ellapsed_seconds)} · ${detail}`}
          </Text>
        </Stack>
      </StackItem>
      <StackItem size="static">
        <Stack direction="horizontal" align="center" gap={1}>
          {canEdit && (
            <Button
              size="sm"
              variant={needsShotDetails ? "secondary" : "ghost"}
              xstyle={styles.compactButton}
              isDisabled={editDisabled}
              aria-label={
                needsShotDetails
                  ? `Add details for ${summary}`
                  : `Edit ${summary}`
              }
              onClick={() => onEditEvent(latestEvent)}
            >
              {needsShotDetails ? "+ Details" : "Edit"}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            xstyle={styles.compactButton}
            icon={<RotateCcw size={15} />}
            isDisabled={undoDisabled}
            aria-label={`Quick undo: ${summary}`}
            onClick={() => onQuickUndo(latestEvent)}
          >
            Undo
          </Button>
        </Stack>
      </StackItem>
    </Stack>
  );
}
