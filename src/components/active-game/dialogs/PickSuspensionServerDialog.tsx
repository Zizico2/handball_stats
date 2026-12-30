"use client";
import { Selector } from "@astryxdesign/core/Selector";
import { Stack } from "@astryxdesign/core/Stack";
import { useState } from "react";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";
import { type ClientId, clientIdSchema, type TeamPlayer } from "@/datamodel";
import { formatPlayerLabelById } from "@/lib/display/formatPlayerLabel";

interface PickSuspensionServerDialogProps {
  activePlayerIds: Set<ClientId>;
  activeSuspensions: ActiveSuspension[];
  disqualifiedPlayerIds?: ReadonlySet<ClientId>;
  offenderId: ClientId;
  open: boolean;
  players: TeamPlayer[];
  onPickServer: (playerId: ClientId | null) => void;
}

export function PickSuspensionServerDialog({
  activePlayerIds,
  activeSuspensions,
  disqualifiedPlayerIds = new Set(),
  offenderId,
  open,
  players,
  onPickServer,
}: PickSuspensionServerDialogProps) {
  const onCourtPlayers = players.filter(
    (player) =>
      activePlayerIds.has(player.id) && !disqualifiedPlayerIds.has(player.id),
  );
  const offenderOnCourt =
    activePlayerIds.has(offenderId) && !disqualifiedPlayerIds.has(offenderId);
  const defaultServer = offenderOnCourt ? offenderId : null;

  const [selectedServer, setSelectedServer] = useState<ClientId | null>(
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
            {formatPlayerLabelById(offenderId, players)} is on the bench. Choose
            an on-court player who will serve this suspension.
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
        value={selectedServer ?? ""}
        onChange={(v) => setSelectedServer(v ? clientIdSchema.parse(v) : null)}
        options={onCourtPlayers.map((p) => ({
          label:
            formatPlayerLabelById(p.id, players) +
            (activeSuspensions.some((s) => s.servedById === p.id)
              ? " · 2 min"
              : ""),
          value: p.id,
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
