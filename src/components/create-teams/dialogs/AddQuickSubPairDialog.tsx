"use client";
import { Stack } from "@astryxdesign/core/Stack";
import { ArrowLeftRight } from "lucide-react";
import { useState } from "react";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";
import { PlayerSelect } from "@/components/ui/PlayerSelect";
import type { QuickSubPair, TeamPlayer } from "@/datamodel";

interface AddQuickSubPairDialogProps {
  existingPairs: QuickSubPair[];
  isOpen: boolean;
  onAdd: (numberA: number, numberB: number) => void;
  onCancel: () => void;
  players: TeamPlayer[];
}

export function AddQuickSubPairDialog({
  existingPairs,
  isOpen,
  onAdd,
  onCancel,
  players,
}: AddQuickSubPairDialogProps) {
  const [playerA, setPlayerA] = useState<number | null>(null);
  const [playerB, setPlayerB] = useState<number | null>(null);

  const handleCancel = () => {
    setPlayerA(null);
    setPlayerB(null);
    onCancel();
  };

  const isDuplicate =
    playerA !== null &&
    playerB !== null &&
    existingPairs.some(
      (pair) =>
        (pair.playerNumberA === playerA && pair.playerNumberB === playerB) ||
        (pair.playerNumberA === playerB && pair.playerNumberB === playerA),
    );

  const isValid =
    playerA !== null && playerB !== null && playerA !== playerB && !isDuplicate;

  const handleSubmit = () => {
    if (!isValid || playerA === null || playerB === null) return;
    onAdd(playerA, playerB);
    setPlayerA(null);
    setPlayerB(null);
  };

  return (
    <FullscreenModal
      isOpen={isOpen}
      onClose={handleCancel}
      title="Add Quick Sub Pair"
    >
      <p>
        Choose two players. In the active game you'll be able to swap them with
        one tap.
      </p>

      <PlayerSelect
        excludeNumber={playerB}
        label="Player A"
        players={players}
        value={playerA}
        onChange={setPlayerA}
      />

      <Stack gap={2}>
        <ArrowLeftRight />
      </Stack>

      <PlayerSelect
        excludeNumber={playerA}
        label="Player B"
        players={players}
        value={playerB}
        onChange={setPlayerB}
      />

      {isDuplicate ? <p>This pair already exists.</p> : null}

      <Button isDisabled={!isValid} variant="primary" onClick={handleSubmit}>
        Add Pair
      </Button>
    </FullscreenModal>
  );
}
