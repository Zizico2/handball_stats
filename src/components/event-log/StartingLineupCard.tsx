import { ListItem } from "@astryxdesign/core/List";
import { formatHalfLabel } from "@/components/event-log/eventDisplay";
import type { ClientId, PlayerEvent } from "@/datamodel";

interface StartingLineupCardProps {
  half: PlayerEvent["half"];
  getPlayerLabel: (number: number, playerId?: ClientId | null) => string;
  startingPlayers: PlayerEvent[];
}

export function StartingLineupCard({
  half,
  getPlayerLabel,
  startingPlayers,
}: StartingLineupCardProps) {
  return (
    <ListItem
      label={<span>{`Starting lineup · ${formatHalfLabel(half)}`}</span>}
      description={
        <small>
          {startingPlayers
            .map((p) => getPlayerLabel(p.player, p.playerId))
            .join(", ")}
        </small>
      }
      startContent={<strong>00:00</strong>}
    />
  );
}
