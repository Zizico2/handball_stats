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
  const constraints = computeStartingLineupConstraints({
    players,
    currentStartingIds,
    activePlayerIds,
    activeSuspensions,
    disqualifiedPlayerIds,
  });

  const [selected, setSelected] = useState<ClientId[]>(
    () => constraints.initialSelection,
  );

  const { targetCount } = constraints;
  const validSelected = selected
    .filter((id) => !disqualifiedPlayerIds.has(id))
    .slice(0, targetCount);

  const handleToggle = (playerId: ClientId) => {
    setSelected((prev) =>
      toggleStartingSelection(
        prev.filter((id) => !disqualifiedPlayerIds.has(id)),
        playerId,
        targetCount,
        disqualifiedPlayerIds,
      ),
    );
  };

  const disqualifiedInRosterCount = players.filter((player) =>
    disqualifiedPlayerIds.has(player.id),
  ).length;
  const isValid = validSelected.length === targetCount;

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
      <Text type="label" weight="semibold" display="block">
        {formatStartingLineupStatus(
          validSelected.length,
          targetCount,
          activeSuspensions.length,
          disqualifiedInRosterCount,
        )}
      </Text>
      <Grid columns={3} gap={1}>
        {players.map((p) => {
          const isSelected = validSelected.includes(p.id);
          const isSuspended = activeSuspensions.some(
            (s) => s.servedById === p.id || s.offenderId === p.id,
          );
          const isDisqualified = disqualifiedPlayerIds.has(p.id);
          const isDisabled = isStartingTileDisabled({
            playerId: p.id,
            selected: validSelected,
            targetCount,
            disqualifiedPlayerIds,
            isSaving,
          });
          const statusSuffix = [
            isSuspended ? "2 min" : null,
            isDisqualified ? "Red card" : null,
          ]
            .filter(Boolean)
            .join(" · ");
          const ariaLabel = [
            formatPlayerLabelById(p.id, [p]),
            isDisqualified ? "Red card" : null,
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
              isDisabled={isDisabled}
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
