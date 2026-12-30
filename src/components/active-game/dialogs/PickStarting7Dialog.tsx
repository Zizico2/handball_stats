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
  isSaving = false,
  onSave,
  onClose,
}: PickStarting7DialogProps) {
  const [selected, setSelected] = useState<ClientId[]>(() =>
    resolveInitialStartingSelection(
      currentStartingIds,
      activePlayerIds,
      new Set(players.map((player) => player.id)),
    ),
  );

  const handleToggle = (playerId: ClientId) => {
    setSelected((prev) =>
      prev.includes(playerId)
        ? prev.filter((id) => id !== playerId)
        : [...prev, playerId],
    );
  };

  const targetCount = Math.min(7, players.length);
  const isValid = selected.length === targetCount;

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
          onClick={() => onSave(selected)}
        >
          Save Lineup
        </Button>
      }
    >
      <strong>
        {selected.length} of {targetCount}
      </strong>
      <Grid columns={3} gap={1}>
        {players.map((p) => (
          <Button
            tile
            key={p.id}
            aria-label={formatPlayerLabelById(p.id, [p])}
            aria-pressed={selected.includes(p.id)}
            variant={selected.includes(p.id) ? "primary" : "secondary"}
            isDisabled={isSaving}
            onClick={() => handleToggle(p.id)}
          >
            <PlayerLabel
              number={p.number}
              name={
                p.name +
                (activeSuspensions.some(
                  (s) => s.servedById === p.id || s.offenderId === p.id,
                )
                  ? " · 2 min"
                  : "")
              }
            />
          </Button>
        ))}
      </Grid>
    </Picker>
  );
}
