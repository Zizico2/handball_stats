import { Grid } from "@astryxdesign/core/Grid";
import { Stack } from "@astryxdesign/core/Stack";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import { Action as Button, PlayerLabel } from "@/components/ui/Court";
import type { TeamPlayer } from "@/datamodel";
import { formatPlayerLabel } from "@/lib/display/formatPlayerLabel";

interface PickPlayerDialogProps {
  players: TeamPlayer[];
  activePlayerNumbers: Set<number>;
  activeSuspensions?: ActiveSuspension[];
  prioritizeActive?: boolean;
  selectionMode?: "all" | "onCourtOnly" | "benchOnly";
  open: boolean;
  title?: string;
  onPickPlayer: (pickedPlayer: number | null) => void;
}

export function PickPlayerDialog({
  players,
  activePlayerNumbers,
  activeSuspensions = [],
  prioritizeActive = true,
  selectionMode = "all",
  open,
  title = "Pick a Player",
  onPickPlayer,
}: PickPlayerDialogProps) {
  const hasStartingLineup = activePlayerNumbers.size > 0;

  const sortedPlayers = [...players].sort((a, b) => {
    if (hasStartingLineup) {
      const aActive = activePlayerNumbers.has(a.number);
      const bActive = activePlayerNumbers.has(b.number);
      if (aActive && !bActive) return prioritizeActive ? -1 : 1;
      if (!aActive && bActive) return prioritizeActive ? 1 : -1;
    }
    return a.number - b.number;
  });

  if (!open) return null;

  const renderTiles = (group: TeamPlayer[]) => (
    <Grid columns={3} gap={1}>
      {group.map((player) => {
        const active = activePlayerNumbers.has(player.number);
        const suspended = activeSuspensions.some(
          (s) => s.offender === player.number || s.servedBy === player.number,
        );
        return (
          <Button
            key={player.id}
            tile
            aria-label={
              (suspended ? "2 min · " : "") +
              formatPlayerLabel(player.number, [player])
            }
            isDisabled={
              selectionMode === "benchOnly"
                ? active
                : selectionMode === "onCourtOnly" && !active
            }
            onClick={() => onPickPlayer(player.number)}
          >
            <PlayerLabel
              number={player.number}
              name={player.name + (suspended ? " · 2 min" : "")}
            />
          </Button>
        );
      })}
    </Grid>
  );
  const onCourt = {
    label: "On court",
    players: sortedPlayers.filter((p) => activePlayerNumbers.has(p.number)),
  };
  const bench = {
    label: "Bench",
    players: sortedPlayers.filter((p) => !activePlayerNumbers.has(p.number)),
  };
  const groups = prioritizeActive ? [onCourt, bench] : [bench, onCourt];

  return (
    <Stack gap={2}>
      <h3>{title}</h3>
      {hasStartingLineup
        ? groups
            .filter((group) => group.players.length > 0)
            .map((group) => (
              <Stack key={group.label} gap={1}>
                <small>{group.label}</small>
                {renderTiles(group.players)}
              </Stack>
            ))
        : renderTiles(sortedPlayers)}
    </Stack>
  );
}
