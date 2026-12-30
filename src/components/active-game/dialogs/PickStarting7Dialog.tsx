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
  disqualifiedPlayerNumbers?: ReadonlySet<number>;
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
  disqualifiedPlayerNumbers = new Set(),
  isSaving = false,
  onSave,
  onClose,
}: PickStarting7DialogProps) {
  const eligiblePlayers = players.filter(
    (player) => !disqualifiedPlayerNumbers.has(player.number),
  );
  const targetCount = Math.min(7, eligiblePlayers.length);

  const [selected, setSelected] = useState(() =>
    resolveInitialStartingSelection(
      currentStartingNumbers,
      activePlayerNumbers,
      new Set(players.map((player) => player.number)),
      disqualifiedPlayerNumbers,
    ).slice(0, targetCount),
  );

  const validSelected = selected
    .filter((number) => !disqualifiedPlayerNumbers.has(number))
    .slice(0, targetCount);

  const handleToggle = (number: number) => {
    if (disqualifiedPlayerNumbers.has(number)) {
      return;
    }
    setSelected((prev) => {
      const cleaned = prev.filter((n) => !disqualifiedPlayerNumbers.has(n));
      if (cleaned.includes(number)) {
        return cleaned.filter((n) => n !== number);
      }
      if (cleaned.length >= targetCount) {
        return cleaned;
      }
      return [...cleaned, number];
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
          const disqualified = disqualifiedPlayerNumbers.has(p.number);
          const suspended = activeSuspensions.some(
            (s) => s.servedBy === p.number || s.offender === p.number,
          );
          const isSelected = validSelected.includes(p.number);
          const statusSuffix = [
            suspended ? "2 min" : null,
            disqualified ? "Red card" : null,
          ]
            .filter(Boolean)
            .join(" · ");
          const ariaLabel = [
            formatPlayerLabel(p.number, [p]),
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
              onClick={() => handleToggle(p.number)}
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
