import { EventLog } from "@/components/event-log/EventLog";
import type { ClientId, GameEvent, GameLineup } from "@/datamodel";
import { buildPlayerLabelByIdMap } from "@/lib/display/formatPlayerLabel";

interface PastGameEventLogProps {
  events: GameEvent[];
  lineups?: GameLineup[];
  players: Array<{
    id: ClientId;
    name: string;
    number: number;
  }>;
}

export function PastGameEventLog({
  events,
  lineups,
  players,
}: PastGameEventLogProps) {
  return (
    <EventLog
      events={events}
      lineups={lineups}
      playerLabels={buildPlayerLabelByIdMap(players)}
    />
  );
}
