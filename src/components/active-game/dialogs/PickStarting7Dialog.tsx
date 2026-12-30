"use client";

import { Grid } from "@astryxdesign/core/Grid";
import { useState } from "react";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import { resolveInitialStartingSelection } from "@/components/active-game/utils/resolveInitialStartingSelection";
import { Action as Button, Picker, PlayerLabel } from "@/components/ui/Court";
import type { ClientId, TeamPlayer } from "@/datamodel";
import { formatPlayerLabelById } from "@/lib/display/formatPlayerLabel";

interface PickStarting7DialogProps {
  open: boolean;
  players: TeamPlayer[];
  currentStartingIds: ClientId[];
  activePlayerIds: Set<ClientId>;
  activeSuspensions?: ActiveSuspension[];
  disqualifiedPlayerIds?: ReadonlySet<ClientId>;
  isSaving?: boolean;
  onSave: (playerIds: ClientId[]) => void;
  onClose: () => void;
}

export function PickStarting7Dialog({
  open,
  players,
  currentStartingIds,
  activePlayerIds,
  activeSuspensions = [],
  disqualifiedPlayerIds = new Set(),
  isSaving = false,
  onSave,
  onClose,
}: PickStarting7DialogProps) {
  const eligiblePlayers = players.filter(
    (player) => !disqualifiedPlayerIds.has(player.id),
  );
  const targetCount = Math.min(7, eligiblePlayers.length);

  const [selected, setSelected] = useState<ClientId[]>(() =>
    resolveInitialStartingSelection(
      currentStartingIds,
      activePlayerIds,
      new Set(players.map((player) => player.id)),
      disqualifiedPlayerIds,
    ).slice(0, targetCount),
  );

  const validSelected = selected
    .filter((id) => !disqualifiedPlayerIds.has(id))
    .slice(0, targetCount);

  const handleToggle = (playerId: ClientId) => {
    if (disqualifiedPlayerIds.has(playerId)) {
      return;
    }
    setSelected((prev) => {
      const cleaned = prev.filter((id) => !disqualifiedPlayerIds.has(id));
      if (cleaned.includes(playerId)) {
        return cleaned.filter((id) => id !== playerId);
      }
      if (cleaned.length >= targetCount) {
        return cleaned;
      }
      return [...cleaned, playerId];
    });
  };

  const isValid = targetCount > 0 && validSelected.length === targetCount;

  return (
    <Picker
      isOpen={open}
      onClose={onClose}
      title="Define Starting Lineup"
      footer={
        <Button
          variant="primary"
          isDisabled={!isValid || isSaving}
          isLoading={isSaving}
          onClick={() => onSave(validSelected)}
        >
          Save Lineup
        </Button>
      }
    >
      <strong>
        {validSelected.length} of {targetCount}
      </strong>
      <Grid columns={3} gap={1}>
        {players.map((p) => {
          const disqualified = disqualifiedPlayerIds.has(p.id);
          const suspended = activeSuspensions.some(
            (s) => s.servedById === p.id || s.offenderId === p.id,
          );
          const isSelected = validSelected.includes(p.id);
          const statusSuffix = [
            suspended ? "2 min" : null,
            disqualified ? "Red card" : null,
          ]
            .filter(Boolean)
            .join(" · ");
          const ariaLabel = [
            formatPlayerLabelById(p.id, [p]),
            disqualified ? "Red card" : null,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <Button
              tile
              key={p.id}
              aria-label={ariaLabel}
              aria-pressed={isSelected}
              variant={isSelected ? "primary" : "secondary"}
              isDisabled={isSaving || disqualified}
              onClick={() => handleToggle(p.id)}
            >
              <PlayerLabel
                number={p.number}
                name={statusSuffix ? `${p.name} · ${statusSuffix}` : p.name}
              />
            </Button>
          );
        })}
      </Grid>
    </Picker>
  );
}
