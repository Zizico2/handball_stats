import { ListItem } from "@astryxdesign/core/List";
import { formatHalfLabel } from "@/components/event-log/eventDisplay";
import type { ClientId, MatchHalf } from "@/datamodel";

interface StartingLineupCardProps {
  half: MatchHalf;
  getPlayerLabel: (playerId: ClientId) => string;
  startingPlayerIds: ClientId[];
}

export function StartingLineupCard({
  half,
  getPlayerLabel,
  startingPlayerIds,
}: StartingLineupCardProps) {
  return (
    <ListItem
      label={<span>{`Starting lineup · ${formatHalfLabel(half)}`}</span>}
      description={
        <small>
          {startingPlayerIds
            .map((playerId) => getPlayerLabel(playerId))
            .join(", ")}
        </small>
      }
      startContent={<strong>00:00</strong>}
    />
  );
}
