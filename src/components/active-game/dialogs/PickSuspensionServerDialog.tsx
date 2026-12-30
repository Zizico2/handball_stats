"use client";
import { Selector } from "@astryxdesign/core/Selector";
import { Stack } from "@astryxdesign/core/Stack";
import { useState } from "react";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";
import type { Player, TeamPlayer } from "@/datamodel";
import { formatPlayerLabel } from "@/lib/display/formatPlayerLabel";

interface PickSuspensionServerDialogProps {
  activePlayerNumbers: Set<number>;
  activeSuspensions: ActiveSuspension[];
  disqualifiedPlayerNumbers?: ReadonlySet<number>;
  offender: Player;
  open: boolean;
  players: TeamPlayer[];
  onPickServer: (player: Player | null) => void;
}

export function PickSuspensionServerDialog({
  activePlayerNumbers,
  activeSuspensions,
  disqualifiedPlayerNumbers = new Set(),
  offender,
  open,
  players,
  onPickServer,
}: PickSuspensionServerDialogProps) {
  const onCourtPlayers = players.filter(
    (player) =>
      activePlayerNumbers.has(player.number) &&
      !disqualifiedPlayerNumbers.has(player.number),
  );
  const offenderOnCourt =
    activePlayerNumbers.has(offender) &&
    !disqualifiedPlayerNumbers.has(offender);
  const defaultServer = offenderOnCourt ? offender : null;

  const [selectedServer, setSelectedServer] = useState<number | null>(
    defaultServer,
  );

  return (
    <FullscreenModal
      isOpen={open}
      onClose={() => onPickServer(null)}
      title="Who Serves the 2 Minute Suspension?"
    >
      {!offenderOnCourt ? (
        <Stack gap={2}>
          <p>
            {formatPlayerLabel(offender, players)} is on the bench. Choose an
            on-court player who will serve this suspension.
          </p>
        </Stack>
      ) : (
        <p>
          The offender is selected by default. Change this only when another
          on-court player will serve the suspension.
        </p>
      )}
      <Selector
        label="Serving player"
        value={selectedServer?.toString() ?? ""}
        onChange={(v) => setSelectedServer(Number(v))}
        options={onCourtPlayers.map((p) => ({
          label:
            formatPlayerLabel(p.number, players) +
            (activeSuspensions.some((s) => s.servedBy === p.number)
              ? " · 2 min"
              : ""),
          value: String(p.number),
        }))}
      />{" "}
      <Button
        isDisabled={selectedServer === null}
        variant="primary"
        onClick={() => {
          if (selectedServer !== null) {
            onPickServer(selectedServer);
          }
        }}
      >
        Save suspension
      </Button>
    </FullscreenModal>
  );
}
