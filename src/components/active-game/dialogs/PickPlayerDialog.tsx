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
  return (
    <Stack gap={2}>
      <h3>{title}</h3>
      <Grid columns={3} gap={1}>
        {sortedPlayers.map((player) => {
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
              variant={active ? "secondary" : "ghost"}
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
    </Stack>
  );
}
