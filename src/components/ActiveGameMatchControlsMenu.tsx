"use client";

import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMatch, useMatchSync } from "@/components/MatchProvider";
import { Action, Picker } from "@/components/ui/Court";
import { formatClockDigits } from "@/lib/display/formatMatchTime";
import { hasUnresolvedMatchMutation } from "@/matchSync";

export default function ActiveGameMatchControlsMenu() {
  const router = useRouter();
  const inGameControls = useMatch().controls;
  const matchSync = useMatchSync();
  const [endConfirmOpen, setEndConfirmOpen] = useState(false);
  const [adjust, setAdjust] = useState<{
    version: number;
    time: string;
  } | null>(null);
  const phase = inGameControls.matchStatus;
  const canAdjust = phase !== null && !inGameControls.isRunning;
  const valid = adjust && /^\d{1,2}:[0-5]\d$/.test(adjust.time);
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
          ...(canAdjust
            ? [
                {
                  label: "Adjust clock",
                  isDisabled: controlDisabled,
                  onClick: () =>
                    setAdjust({
                      version: inGameControls.clockVersion,
                      time: formatClockDigits(
                        inGameControls.clockMinutes,
                        inGameControls.clockSeconds,
                      ),
                    }),
                },
              ]
            : []),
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
      {adjust && (
        <Picker title="Adjust clock" isOpen onClose={() => setAdjust(null)}>
          <TextInput
            label="Elapsed time (MM:SS)"
            value={adjust.time}
            onChange={(time) => setAdjust({ ...adjust, time })}
          />
          <p>
            {!canAdjust || adjust.version !== inGameControls.clockVersion
              ? "Clock changed. Reopen to adjust."
              : "Recorded events keep their original times."}
          </p>
          <Action
            variant="primary"
            isDisabled={
              !canAdjust ||
              !valid ||
              controlDisabled ||
              adjust.version !== inGameControls.clockVersion
            }
            onClick={async () => {
              if (!phase) return;
              const [min, sec] = adjust.time.split(":").map(Number);
              if (
                await inGameControls.onAdjustClock({
                  type: "adjust",
                  phase,
                  seconds: min * 60 + sec,
                  version: adjust.version,
                })
              )
                setAdjust(null);
            }}
          >
            Set clock
          </Action>
        </Picker>
      )}
      <AlertDialog
        isOpen={endConfirmOpen}
        onOpenChange={setEndConfirmOpen}
        title="End match?"
        description={`${inGameControls.scoreLine} · ${inGameControls.eventCount} events. The log will move to Past Games.`}
        actionLabel="End match"
        actionVariant="destructive"
        isActionLoading={isEnding}
        onAction={async () => {
          setIsEnding(true);
          const id = inGameControls.gameId;
          try {
            if ((await inGameControls.onEndMatch()) && id) {
              router.push(`/past-games/${id}`);
              // Discard the list prefetched before the active game was finished.
              router.refresh();
            }
          } finally {
            setIsEnding(false);
            setEndConfirmOpen(false);
          }
        }}
      />
    </>
  );
}
