"use client";

import { Grid } from "@astryxdesign/core/Grid";
import { useState } from "react";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import { resolveInitialStartingSelection } from "@/components/active-game/utils/resolveInitialStartingSelection";
import { Action as Button, Picker, PlayerLabel } from "@/components/ui/Court";
import type { TeamPlayer } from "@/datamodel";
import { formatPlayerLabel } from "@/lib/display/formatPlayerLabel";

interface PickStarting7DialogProps {
  open: boolean;
  players: TeamPlayer[];
  currentStartingNumbers: number[];
  activePlayerNumbers: Set<number>;
  activeSuspensions?: ActiveSuspension[];
  isSaving?: boolean;
  onSave: (numbers: number[]) => void;
  onClose: () => void;
}

export function PickStarting7Dialog({
  open,
  players,
  currentStartingNumbers,
  activePlayerNumbers,
  activeSuspensions = [],
  isSaving = false,
  onSave,
  onClose,
}: PickStarting7DialogProps) {
  const [selected, setSelected] = useState(() =>
    resolveInitialStartingSelection(
      currentStartingNumbers,
      activePlayerNumbers,
      new Set(players.map((player) => player.number)),
    ),
  );

  const handleToggle = (number: number) => {
    setSelected((prev) =>
      prev.includes(number)
        ? prev.filter((n) => n !== number)
        : [...prev, number],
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
            aria-label={formatPlayerLabel(p.number, [p])}
            aria-pressed={selected.includes(p.number)}
            variant={selected.includes(p.number) ? "primary" : "secondary"}
            isDisabled={isSaving}
            onClick={() => handleToggle(p.number)}
          >
            <PlayerLabel
              number={p.number}
              name={
                p.name +
                (activeSuspensions.some(
                  (s) => s.servedBy === p.number || s.offender === p.number,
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
