"use client";
import { Stack } from "@astryxdesign/core/Stack";
import { ArrowLeftRight } from "lucide-react";
import { useState } from "react";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";
import { PlayerSelect } from "@/components/ui/PlayerSelect";
import type { ClientId, QuickSubPair, TeamPlayer } from "@/datamodel";

interface AddQuickSubPairDialogProps {
  existingPairs: QuickSubPair[];
  isOpen: boolean;
  onAdd: (playerAId: ClientId, playerBId: ClientId) => void;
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
  const [playerAId, setPlayerAId] = useState<ClientId | null>(null);
  const [playerBId, setPlayerBId] = useState<ClientId | null>(null);

  const handleCancel = () => {
    setPlayerAId(null);
    setPlayerBId(null);
    onCancel();
  };

  const isDuplicate =
    playerAId !== null &&
    playerBId !== null &&
    existingPairs.some(
      (pair) =>
        (pair.playerAId === playerAId && pair.playerBId === playerBId) ||
        (pair.playerAId === playerBId && pair.playerBId === playerAId),
    );

  const isValid =
    playerAId !== null &&
    playerBId !== null &&
    playerAId !== playerBId &&
    !isDuplicate;

  const handleSubmit = () => {
    if (!isValid || playerAId === null || playerBId === null) return;
    onAdd(playerAId, playerBId);
    setPlayerAId(null);
    setPlayerBId(null);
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
        excludePlayerId={playerBId}
        label="Player A"
        players={players}
        value={playerAId}
        onChange={setPlayerAId}
      />

      <Stack gap={2}>
        <ArrowLeftRight />
      </Stack>

      <PlayerSelect
        excludePlayerId={playerAId}
        label="Player B"
        players={players}
        value={playerBId}
        onChange={setPlayerBId}
      />

      {isDuplicate ? <p>This pair already exists.</p> : null}

      <Button isDisabled={!isValid} variant="primary" onClick={handleSubmit}>
        Add Pair
      </Button>
    </FullscreenModal>
  );
}
