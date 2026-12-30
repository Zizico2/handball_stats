"use client";

import { Grid } from "@astryxdesign/core/Grid";
import { Text } from "@astryxdesign/core/Text";
import { useState } from "react";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import {
  computeStartingLineupConstraints,
  formatStartingLineupStatus,
  isStartingTileDisabled,
  toggleStartingSelection,
} from "@/components/active-game/utils/resolveInitialStartingSelection";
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
  disqualifiedPlayerNumbers = new Set<number>(),
  isSaving = false,
  onSave,
  onClose,
}: PickStarting7DialogProps) {
  const constraints = computeStartingLineupConstraints({
    players,
    currentStartingNumbers,
    activePlayerNumbers,
    activeSuspensions,
    disqualifiedPlayerNumbers,
  });

  const [selected, setSelected] = useState<number[]>(
    () => constraints.initialSelection,
  );

  const { targetCount } = constraints;

  const handleToggle = (number: number) => {
    setSelected((prev) =>
      toggleStartingSelection(
        prev,
        number,
        targetCount,
        disqualifiedPlayerNumbers,
      ),
    );
  };

  const disqualifiedInRosterCount = players.filter((player) =>
    disqualifiedPlayerNumbers.has(player.number),
  ).length;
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
      <Text type="label" weight="semibold" display="block">
        {formatStartingLineupStatus(
          selected.length,
          targetCount,
          activeSuspensions.length,
          disqualifiedInRosterCount,
        )}
      </Text>
      <Grid columns={3} gap={1}>
        {players.map((p) => {
          const isSelected = selected.includes(p.number);
          const isSuspended = activeSuspensions.some(
            (s) => s.servedBy === p.number || s.offender === p.number,
          );
          const isDisqualified = disqualifiedPlayerNumbers.has(p.number);
          const isDisabled = isStartingTileDisabled({
            playerNumber: p.number,
            selected,
            targetCount,
            disqualifiedPlayerNumbers,
            isSaving,
          });
          const suffix =
            isSuspended && isDisqualified
              ? " · 2 min · Disqualified"
              : isDisqualified
                ? " · Disqualified"
                : isSuspended
                  ? " · 2 min"
                  : "";

          return (
            <Button
              tile
              key={p.id}
              aria-label={formatPlayerLabel(p.number, [p])}
              aria-pressed={isSelected}
              variant={isSelected ? "primary" : "secondary"}
              isDisabled={isDisabled}
              onClick={() => handleToggle(p.number)}
            >
              <PlayerLabel number={p.number} name={p.name + suffix} />
            </Button>
          );
        })}
      </Grid>
    </Picker>
  );
}
