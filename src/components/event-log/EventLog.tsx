"use client";

import { List } from "@astryxdesign/core/List";
import { Stack } from "@astryxdesign/core/Stack";
import { useMemo } from "react";
import { EventLogTimeline } from "@/components/event-log/EventLogTimeline";
import { UndoLastEventControl } from "@/components/event-log/UndoLastEventControl";
import type { ClientId, MatchEvent, PlayerEvent } from "@/datamodel";

interface EventLogProps {
  matchEvents?: MatchEvent[];
  events: PlayerEvent[];
  getPlayerLabel?: (playerId: ClientId) => string;
  playerLabels?: Record<ClientId, string>;
  hideHeader?: boolean;
  undoDisabled?: boolean;
  undoEventLabel?: string | null;
  onUndoLastEvent?: () => void;
  editDisabled?: boolean;
  onEditEvent?: (event: PlayerEvent) => void;
}

export function EventLog({
  matchEvents,
  events,
  getPlayerLabel,
  playerLabels,
  hideHeader = false,
  undoDisabled = true,
  undoEventLabel = null,
  onUndoLastEvent,
  editDisabled = false,
  onEditEvent,
}: EventLogProps) {
  const resolvePlayerLabel = useMemo(() => {
    if (getPlayerLabel) {
      return getPlayerLabel;
    }

    const labels = playerLabels ?? ({} as Record<ClientId, string>);
    return (playerId: ClientId) => labels[playerId] ?? playerId;
  }, [getPlayerLabel, playerLabels]);

  return (
    <Stack gap={2}>
      {hideHeader ? null : onUndoLastEvent ? (
        <UndoLastEventControl
          disabled={undoDisabled}
          eventLabel={undoEventLabel}
          onConfirmUndo={onUndoLastEvent}
        />
      ) : (
        <h2>Match Log</h2>
      )}
      <List>
        <EventLogTimeline
          matchEvents={matchEvents}
          events={events}
          getPlayerLabel={resolvePlayerLabel}
          editDisabled={editDisabled}
          onEditEvent={onEditEvent}
        />
      </List>
    </Stack>
  );
}
