"use client";

import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { List, ListItem } from "@astryxdesign/core/List";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { Section } from "@astryxdesign/core/Section";
import { Stack } from "@astryxdesign/core/Stack";
import { useState } from "react";
import { Action as Button } from "@/components/ui/Court";
import type { QuickSubPair, Team, TeamPlayer } from "@/datamodel";
import { formatPlayerLabelById } from "@/lib/display/formatPlayerLabel";
import { quickSubPairReferencesPlayer } from "@/lib/quickSubPairs";

interface TeamCardProps {
  onAddPlayer: () => void;
  onAddQuickSubPair: () => void;
  onDeletePlayer: (player: TeamPlayer) => void;
  onDeleteQuickSubPair: (pair: QuickSubPair) => void;
  onDeleteTeam: () => void;
  pairs: QuickSubPair[];
  players: TeamPlayer[];
  team: Team;
}

export function TeamCard({
  onAddPlayer,
  onAddQuickSubPair,
  onDeletePlayer,
  onDeleteQuickSubPair,
  onDeleteTeam,
  pairs,
  players,
  team,
}: TeamCardProps) {
  const [playerPendingDeletion, setPlayerPendingDeletion] =
    useState<TeamPlayer | null>(null);

  const affectedPairCount = playerPendingDeletion
    ? pairs.filter((pair) =>
        quickSubPairReferencesPlayer(pair, playerPendingDeletion),
      ).length
    : 0;

  const requestPlayerDeletion = (player: TeamPlayer) => {
    const affectsQuickSubPairs = pairs.some((pair) =>
      quickSubPairReferencesPlayer(pair, player),
    );

    if (affectsQuickSubPairs) {
      setPlayerPendingDeletion(player);
      return;
    }

    onDeletePlayer(player);
  };

  return (
    <Section padding={3} variant="section">
      <Stack gap={2}>
        <Stack direction="horizontal" justify="between" align="center">
          <h2>{team.name}</h2>
          <MoreMenu
            label="Team options"
            items={[{ label: "Delete team", onClick: onDeleteTeam }]}
          />
        </Stack>
        <Button onClick={onAddPlayer} variant="primary">
          Add Player
        </Button>
        <List>
          {players
            .toSorted((a, b) => a.number - b.number)
            .map((p) => (
              <ListItem
                key={p.id}
                label={<span>{p.name}</span>}
                startContent={<strong>#{p.number}</strong>}
                endContent={
                  <Button
                    variant="ghost"
                    onClick={() => requestPlayerDeletion(p)}
                  >
                    Remove
                  </Button>
                }
              />
            ))}
        </List>
        <Stack direction="horizontal" justify="between" align="center">
          <h3>Quick substitutions</h3>
          <Button isDisabled={players.length < 2} onClick={onAddQuickSubPair}>
            Add pair
          </Button>
        </Stack>
        <List>
          {pairs.map((pair) => (
            <ListItem
              key={pair.id}
              label={
                <span>{`${formatPlayerLabelById(pair.playerAId, players)} ↔ ${formatPlayerLabelById(pair.playerBId, players)}`}</span>
              }
              endContent={
                <Button
                  variant="ghost"
                  onClick={() => onDeleteQuickSubPair(pair)}
                >
                  Remove
                </Button>
              }
            />
          ))}
        </List>
        <AlertDialog
          isOpen={!!playerPendingDeletion}
          onOpenChange={(v) => {
            if (!v) setPlayerPendingDeletion(null);
          }}
          title="Remove player?"
          description={`Removing ${playerPendingDeletion?.name} also removes ${affectedPairCount} quick substitution pairs.`}
          actionLabel="Remove player"
          actionVariant="destructive"
          onAction={() => {
            if (playerPendingDeletion) onDeletePlayer(playerPendingDeletion);
            setPlayerPendingDeletion(null);
          }}
        />
      </Stack>
    </Section>
  );
}
