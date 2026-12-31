import { EventLog } from "@/components/event-log/EventLog";
import type { ClientId, MatchEvent, PlayerEvent } from "@/datamodel";
import { buildPlayerLabelByIdMap } from "@/lib/display/formatPlayerLabel";

interface PastGameEventLogProps {
  matchEvents?: MatchEvent[];
  events: PlayerEvent[];
  players: Array<{
    id: ClientId;
    name: string;
    number: number;
  }>;
}

export function PastGameEventLog({
  matchEvents,
  events,
  players,
}: PastGameEventLogProps) {
  return (
    <EventLog
      matchEvents={matchEvents}
      events={events}
      playerLabels={buildPlayerLabelByIdMap(players)}
    />
  );
}
