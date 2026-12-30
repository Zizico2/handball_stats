import { EventLog } from "@/components/event-log/EventLog";
import type { ClientId, PlayerEvent } from "@/datamodel";
import { buildPlayerLabelByIdMap } from "@/lib/display/formatPlayerLabel";

interface PastGameEventLogProps {
  events: PlayerEvent[];
  players: Array<{
    id: ClientId;
    name: string;
    number: number;
  }>;
}

export function PastGameEventLog({ events, players }: PastGameEventLogProps) {
  return (
    <EventLog events={events} playerLabels={buildPlayerLabelByIdMap(players)} />
  );
}
