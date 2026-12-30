import { ListItem } from "@astryxdesign/core/List";
import { formatHalfLabel } from "@/components/event-log/eventDisplay";
import type { PlayerEvent } from "@/datamodel";

interface StartingLineupCardProps {
  half: PlayerEvent["half"];
  getPlayerLabel: (number: number) => string;
  startingPlayers: PlayerEvent[];
}

export function StartingLineupCard({
  half,
  getPlayerLabel,
  startingPlayers,
}: StartingLineupCardProps) {
  return (
    <ListItem
      label={`Starting lineup · ${formatHalfLabel(half)}`}
      description={startingPlayers
        .map((p) => getPlayerLabel(p.player))
        .join(", ")}
      startContent={<strong>00:00</strong>}
    />
  );
}
