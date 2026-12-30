"use client";
import { Stack } from "@astryxdesign/core/Stack";
import { ArrowLeftRight } from "lucide-react";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";
import type { QuickSubPair, TeamPlayer } from "@/datamodel";
import { formatPlayerLabel } from "@/lib/display/formatPlayerLabel";
import { filterQuickSubPairsForRoster } from "@/lib/quickSubPairs";

interface QuickSubDialogProps {
  open: boolean;
  pairs: QuickSubPair[];
  players: TeamPlayer[];
  activePlayerNumbers: Set<number>;
  activeSuspensions?: ActiveSuspension[];
  disqualifiedPlayerNumbers?: ReadonlySet<number>;
  isSaving?: boolean;
  onQuickSub: (playerOut: number, playerIn: number) => void;
  onPickManually: () => void;
  onClose: () => void;
}

export function QuickSubDialog({
  open,
  pairs,
  players,
  activePlayerNumbers,
  activeSuspensions = [],
  disqualifiedPlayerNumbers = new Set(),
  isSaving = false,
  onQuickSub,
  onPickManually,
  onClose,
}: QuickSubDialogProps) {
  const getPlayerLabel = (num: number) => formatPlayerLabel(num, players);
  const getSuspensionCount = (num: number) =>
    activeSuspensions.filter(
      (suspension) =>
        suspension.offender === num || suspension.servedBy === num,
    ).length;
  const renderPlayerLabel = (num: number) => {
    const suspensionCount = getSuspensionCount(num);
    const disqualified = disqualifiedPlayerNumbers.has(num);
    return (
      <span>
        {suspensionCount > 0 ? (
          <strong>
            {suspensionCount > 1 ? `2 min ×${suspensionCount}` : "2 min"}{" "}
          </strong>
        ) : null}
        {getPlayerLabel(num)}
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
              const aDisqualified = disqualifiedPlayerNumbers.has(
                pair.playerNumberA,
              );
              const bDisqualified = disqualifiedPlayerNumbers.has(
                pair.playerNumberB,
              );
              const aOnCourt = activePlayerNumbers.has(pair.playerNumberA);
              const bOnCourt = activePlayerNumbers.has(pair.playerNumberB);

              let playerOut: number | null = null;
              let playerIn: number | null = null;
              let disabledReason: string | null = null;

              if (aDisqualified || bDisqualified) {
                disabledReason = "Disqualified (Red card)";
              } else if (aOnCourt && bOnCourt) {
                disabledReason = "Both on court";
              } else if (!aOnCourt && !bOnCourt) {
                disabledReason = "Both on bench";
              } else if (aOnCourt) {
                playerOut = pair.playerNumberA;
                playerIn = pair.playerNumberB;
              } else {
                playerOut = pair.playerNumberB;
                playerIn = pair.playerNumberA;
              }

              const isDisabled = disabledReason !== null || isSaving;

              return (
                <Button
                  key={pair.id}
                  isDisabled={isDisabled}
                  isLoading={isSaving && disabledReason === null}
                  variant={disabledReason !== null ? "secondary" : "primary"}
                  onClick={() => {
                    if (playerOut !== null && playerIn !== null && !isSaving) {
                      onQuickSub(playerOut, playerIn);
                    }
                  }}
                >
                  <Stack gap={2}>
                    <p>{renderPlayerLabel(pair.playerNumberA)}</p>
                    <ArrowLeftRight />
                    <p>{renderPlayerLabel(pair.playerNumberB)}</p>
                  </Stack>
                  {disabledReason ? <p>{disabledReason}</p> : null}
                  {!disabledReason &&
                  playerOut !== null &&
                  playerIn !== null ? (
                    <p>
                      {getPlayerLabel(playerOut)} out /{" "}
                      {getPlayerLabel(playerIn)} in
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
