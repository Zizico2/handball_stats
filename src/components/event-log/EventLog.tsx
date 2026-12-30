"use client";

import { List } from "@astryxdesign/core/List";
import { Stack } from "@astryxdesign/core/Stack";
import { useMemo } from "react";
import { EventLogTimeline } from "@/components/event-log/EventLogTimeline";
import { UndoLastEventControl } from "@/components/event-log/UndoLastEventControl";
import type { PlayerEvent } from "@/datamodel";

interface EventLogProps {
  events: PlayerEvent[];
  getPlayerLabel?: (number: number) => string;
  playerLabels?: Record<number, string>;
  undoDisabled?: boolean;
  undoEventLabel?: string | null;
  onUndoLastEvent?: () => void;
}

export function EventLog({
  events,
  getPlayerLabel,
  playerLabels,
  undoDisabled = true,
  undoEventLabel = null,
  onUndoLastEvent,
}: EventLogProps) {
  const resolvePlayerLabel = useMemo(() => {
    if (getPlayerLabel) {
      return getPlayerLabel;
    }

    const labels = playerLabels ?? {};
    return (number: number) => labels[number] ?? `#${number}`;
  }, [getPlayerLabel, playerLabels]);

  return (
    <Stack gap={2}>
      {onUndoLastEvent ? (
        <UndoLastEventControl
          disabled={undoDisabled}
          eventLabel={undoEventLabel}
          onConfirmUndo={onUndoLastEvent}
        />
      ) : (
        <h2>Match Log</h2>
      )}
      <List>
        <EventLogTimeline events={events} getPlayerLabel={resolvePlayerLabel} />
      </List>
    </Stack>
  );
}
