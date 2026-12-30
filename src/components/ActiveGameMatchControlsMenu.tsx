"use client";

import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMatch, useMatchSync } from "@/components/MatchProvider";
import { hasUnresolvedMatchMutation } from "@/matchSync";

export default function ActiveGameMatchControlsMenu() {
  const router = useRouter();
  const inGameControls = useMatch().controls;
  const matchSync = useMatchSync();
  const [endConfirmOpen, setEndConfirmOpen] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const hasUnresolvedMutation = hasUnresolvedMatchMutation(matchSync);

  if (!inGameControls.hasActiveGame) return null;
  const controlDisabled =
    isEnding || hasUnresolvedMutation || inGameControls.isClockMutationPending;

  return (
    <>
      <MoreMenu
        label="Match controls"
        items={[
          ...(inGameControls.matchStatus === "halftime"
            ? [
                {
                  label: "Return to first half",
                  isDisabled: controlDisabled,
                  onClick: () => {
                    void inGameControls.onReturnToFirstHalf();
                  },
                },
              ]
            : []),
          {
            label: "End match",
            isDisabled: controlDisabled,
            onClick: () => setEndConfirmOpen(true),
          },
        ]}
      />
      <AlertDialog
        isOpen={endConfirmOpen}
        onOpenChange={setEndConfirmOpen}
        title="End match?"
        description={`${inGameControls.teamName} · ${inGameControls.goals} goals · ${inGameControls.eventCount} events. The log will move to Past Games.`}
        actionLabel="End match"
        actionVariant="destructive"
        isActionLoading={isEnding}
        onAction={async () => {
          setIsEnding(true);
          const id = inGameControls.gameId;
          try {
            if ((await inGameControls.onEndMatch()) && id)
              router.push(`/past-games/${id}`);
          } finally {
            setIsEnding(false);
            setEndConfirmOpen(false);
          }
        }}
      />
    </>
  );
}
