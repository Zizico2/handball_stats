import { Grid } from "@astryxdesign/core/Grid";
import { Stack } from "@astryxdesign/core/Stack";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import { Action as Button, PlayerLabel } from "@/components/ui/Court";
import type { ClientId, TeamPlayer } from "@/datamodel";
import { formatPlayerLabelById } from "@/lib/display/formatPlayerLabel";

interface PickPlayerDialogProps {
  players: TeamPlayer[];
  activePlayerIds: Set<ClientId>;
  activeSuspensions?: ActiveSuspension[];
  prioritizeActive?: boolean;
  selectionMode?: "all" | "onCourtOnly" | "benchOnly";
  open: boolean;
  title?: string;
  onPickPlayer: (pickedPlayerId: ClientId | null) => void;
}

export function PickPlayerDialog({
  players,
  activePlayerIds,
  activeSuspensions = [],
  prioritizeActive = true,
  selectionMode = "all",
  open,
  title = "Pick a Player",
  onPickPlayer,
}: PickPlayerDialogProps) {
  const hasStartingLineup = activePlayerIds.size > 0;

  const sortedPlayers = [...players].sort((a, b) => {
    if (hasStartingLineup) {
      const aActive = activePlayerIds.has(a.id);
      const bActive = activePlayerIds.has(b.id);
      if (aActive && !bActive) return prioritizeActive ? -1 : 1;
      if (!aActive && bActive) return prioritizeActive ? 1 : -1;
    }
    return a.number - b.number;
  });

  if (!open) return null;

  const renderTiles = (group: TeamPlayer[]) => (
    <Grid columns={3} gap={1}>
      {group.map((player) => {
        const active = activePlayerIds.has(player.id);
        const suspended = activeSuspensions.some(
          (s) => s.offenderId === player.id || s.servedById === player.id,
        );
        return (
          <Button
            key={player.id}
            tile
            aria-label={
              (suspended ? "2 min · " : "") +
              formatPlayerLabelById(player.id, [player])
            }
            isDisabled={
              selectionMode === "benchOnly"
                ? active
                : selectionMode === "onCourtOnly" && !active
            }
            onClick={() => onPickPlayer(player.id)}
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
    players: sortedPlayers.filter((p) => activePlayerIds.has(p.id)),
  };
  const bench = {
    label: "Bench",
    players: sortedPlayers.filter((p) => !activePlayerIds.has(p.id)),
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
