"use client";

import { List } from "@astryxdesign/core/List";
import { Stack } from "@astryxdesign/core/Stack";
import { useMemo } from "react";
import { EventLogTimeline } from "@/components/event-log/EventLogTimeline";
import { UndoLastEventControl } from "@/components/event-log/UndoLastEventControl";
import type { ClientId, PlayerEvent } from "@/datamodel";

interface EventLogProps {
  events: PlayerEvent[];
  getPlayerLabel?: (number: number, playerId?: ClientId | null) => string;
  playerLabels?: Record<number, string>;
  playerNamesById?: Record<string, string>;
  undoDisabled?: boolean;
  undoEventLabel?: string | null;
  onUndoLastEvent?: () => void;
}

export function EventLog({
  events,
  getPlayerLabel,
  playerLabels,
  playerNamesById,
  undoDisabled = true,
  undoEventLabel = null,
  onUndoLastEvent,
}: EventLogProps) {
  const resolvePlayerLabel = useMemo(() => {
    if (getPlayerLabel) {
      return getPlayerLabel;
    }

    const labels = playerLabels ?? {};
    const namesById = playerNamesById ?? {};
    return (number: number, playerId?: ClientId | null) => {
      if (playerId != null && namesById[playerId] !== undefined) {
        return `#${number} ${namesById[playerId]}`;
      }
      return labels[number] ?? `#${number}`;
    };
  }, [getPlayerLabel, playerLabels, playerNamesById]);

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
