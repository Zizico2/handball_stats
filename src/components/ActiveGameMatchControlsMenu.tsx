"use client";

import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { useAtomValue } from "jotai";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { inGameControlsAtom } from "@/inGameControlsAtoms";
import { matchSyncAtom } from "@/matchSyncAtom";

export default function ActiveGameMatchControlsMenu() {
  const router = useRouter();
  const inGameControls = useAtomValue(inGameControlsAtom);
  const matchSync = useAtomValue(matchSyncAtom);
  const [endConfirmOpen, setEndConfirmOpen] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const hasUnresolvedMutation =
    matchSync.status === "saving" || matchSync.status === "failed";

  if (!inGameControls.hasActiveGame) return null;
  return (
    <>
      <MoreMenu
        label="Match controls"
        items={[
          {
            label: "End match",
            isDisabled:
              isEnding ||
              hasUnresolvedMutation ||
              inGameControls.isClockMutationPending,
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
