import { EventLog } from "@/components/event-log/EventLog";
import type { ClientId, PlayerEvent } from "@/datamodel";
import {
  buildPlayerLabelMap,
  buildPlayerNameByIdMap,
} from "@/lib/display/formatPlayerLabel";

interface PastGameEventLogProps {
  events: PlayerEvent[];
  players: Array<{
    id?: ClientId | null;
    name: string;
    number: number;
  }>;
}

export function PastGameEventLog({ events, players }: PastGameEventLogProps) {
  return (
    <EventLog
      events={events}
      playerLabels={buildPlayerLabelMap(players)}
      playerNamesById={buildPlayerNameByIdMap(players)}
    />
  );
}
