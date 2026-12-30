"use client";
import { Stack } from "@astryxdesign/core/Stack";
import { ArrowLeftRight } from "lucide-react";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";
import type { ClientId, QuickSubPair, TeamPlayer } from "@/datamodel";
import { formatPlayerLabelById } from "@/lib/display/formatPlayerLabel";
import { filterQuickSubPairsForRoster } from "@/lib/quickSubPairs";

interface QuickSubDialogProps {
  open: boolean;
  pairs: QuickSubPair[];
  players: TeamPlayer[];
  activePlayerIds: Set<ClientId>;
  activeSuspensions?: ActiveSuspension[];
  disqualifiedPlayerIds?: ReadonlySet<ClientId>;
  isSaving?: boolean;
  onQuickSub: (playerOutId: ClientId, playerInId: ClientId) => void;
  onPickManually: () => void;
  onClose: () => void;
}

export function QuickSubDialog({
  open,
  pairs,
  players,
  activePlayerIds,
  activeSuspensions = [],
  disqualifiedPlayerIds = new Set(),
  isSaving = false,
  onQuickSub,
  onPickManually,
  onClose,
}: QuickSubDialogProps) {
  const getPlayerLabel = (playerId: ClientId) =>
    formatPlayerLabelById(playerId, players);
  const getSuspensionCount = (playerId: ClientId) =>
    activeSuspensions.filter(
      (suspension) =>
        suspension.offenderId === playerId ||
        suspension.servedById === playerId,
    ).length;
  const renderPlayerLabel = (playerId: ClientId) => {
    const suspensionCount = getSuspensionCount(playerId);
    const disqualified = disqualifiedPlayerIds.has(playerId);
    return (
      <span>
        {suspensionCount > 0 ? (
          <strong>
            {suspensionCount > 1 ? `2 min ×${suspensionCount}` : "2 min"}{" "}
          </strong>
        ) : null}
        {getPlayerLabel(playerId)}
        {disqualified ? " · Red card" : ""}
      </span>
    );
  };
  const rosteredPairs = filterQuickSubPairsForRoster(pairs, players);

  return (
    <FullscreenModal isOpen={open} onClose={onClose} title="Substitution">
      {rosteredPairs.length > 0 && (
        <>
          <p>Quick Substitutions</p>
          <Stack gap={2}>
            {rosteredPairs.map((pair) => {
              const aDisqualified = disqualifiedPlayerIds.has(pair.playerAId);
              const bDisqualified = disqualifiedPlayerIds.has(pair.playerBId);
              const aOnCourt = activePlayerIds.has(pair.playerAId);
              const bOnCourt = activePlayerIds.has(pair.playerBId);

              let playerOutId: ClientId | null = null;
              let playerInId: ClientId | null = null;
              let disabledReason: string | null = null;

              if (aDisqualified || bDisqualified) {
                disabledReason = "Disqualified (Red card)";
              } else if (aOnCourt && bOnCourt) {
                disabledReason = "Both on court";
              } else if (!aOnCourt && !bOnCourt) {
                disabledReason = "Both on bench";
              } else if (aOnCourt) {
                playerOutId = pair.playerAId;
                playerInId = pair.playerBId;
              } else {
                playerOutId = pair.playerBId;
                playerInId = pair.playerAId;
              }

              const isDisabled = disabledReason !== null || isSaving;

              return (
                <Button
                  key={pair.id}
                  isDisabled={isDisabled}
                  isLoading={isSaving && disabledReason === null}
                  variant={disabledReason !== null ? "secondary" : "primary"}
                  onClick={() => {
                    if (
                      playerOutId !== null &&
                      playerInId !== null &&
                      !isSaving
                    ) {
                      onQuickSub(playerOutId, playerInId);
                    }
                  }}
                >
                  <Stack gap={2}>
                    <p>{renderPlayerLabel(pair.playerAId)}</p>
                    <ArrowLeftRight />
                    <p>{renderPlayerLabel(pair.playerBId)}</p>
                  </Stack>
                  {disabledReason ? <p>{disabledReason}</p> : null}
                  {!disabledReason &&
                  playerOutId !== null &&
                  playerInId !== null ? (
                    <p>
                      {getPlayerLabel(playerOutId)} out /{" "}
                      {getPlayerLabel(playerInId)} in
                    </p>
                  ) : null}
                </Button>
              );
            })}
          </Stack>
          <Stack gap={2}>
            <hr />
            <p>or</p>
            <hr />
          </Stack>
        </>
      )}
      <Button
        isDisabled={isSaving}
        size="lg"
        variant="secondary"
        onClick={onPickManually}
      >
        Pick players manually →
      </Button>
    </FullscreenModal>
  );
}
