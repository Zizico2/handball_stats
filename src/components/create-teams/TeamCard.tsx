"use client";

import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { List, ListItem } from "@astryxdesign/core/List";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { Section } from "@astryxdesign/core/Section";
import { Stack, StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { useEffect, useState } from "react";
import { Action as Button } from "@/components/ui/Court";
import type { QuickSubPair, Team, TeamPlayer } from "@/datamodel";
import { formatPlayerLabelById } from "@/lib/display/formatPlayerLabel";
import { quickSubPairReferencesPlayer } from "@/lib/quickSubPairs";
import { AddPlayerDialog } from "./dialogs/AddPlayerDialog";
import { PasteRosterDialog } from "./dialogs/PasteRosterDialog";
import { useRoster } from "./hooks/useRoster";

interface TeamCardProps {
  archived: TeamPlayer[];
  onAddQuickSubPair: () => void;
  onDeleteQuickSubPair: (pair: QuickSubPair) => void;
  onDeleteTeam: () => void;
  pairs: QuickSubPair[];
  players: TeamPlayer[];
  team: Team;
}

export function TeamCard({
  archived,
  onAddQuickSubPair,
  onDeleteQuickSubPair,
  onDeleteTeam,
  pairs,
  players,
  team,
}: TeamCardProps) {
  const [playerPendingDeletion, setPlayerPendingDeletion] =
    useState<TeamPlayer | null>(null);

  const roster = useRoster(team.id);
  const [dialog, setDialog] = useState<
    "add" | "paste" | { mode: "edit" | "restore"; player: TeamPlayer } | null
  >(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const [removed, setRemoved] = useState<TeamPlayer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), 8000);
    return () => clearTimeout(timer);
  }, [removed]);
  async function onDeletePlayer(player: TeamPlayer) {
    setBusy(true);
    setError("");
    try {
      await roster.remove(player);
      setRemoved(player);
    } catch {
      setError("Couldn’t remove player. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function restore(player: TeamPlayer) {
    setRemoved(null);
    setError("");
    if (players.some((p) => p.number === player.number)) {
      setDialog({ mode: "restore", player });
      return;
    }
    setBusy(true);
    try {
      await roster.restore(player, player.number);
    } catch {
      setDialog({ mode: "restore", player });
    } finally {
      setBusy(false);
    }
  }
  const close = () => setDialog(null);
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
            items={[
              {
                label: showRemoved ? "Hide removed players" : "Removed players",
                onClick: () => setShowRemoved(!showRemoved),
              },
              { label: "Delete team", onClick: onDeleteTeam },
            ]}
          />
        </Stack>
        <Stack direction="horizontal" gap={2}>
          <Button onClick={() => setDialog("add")} variant="primary">
            Add Player
          </Button>
          <Button onClick={() => setDialog("paste")}>Paste roster</Button>
        </Stack>
        {error && <p role="alert">{error}</p>}
        {removed && (
          <Stack direction="horizontal" align="center" justify="between">
            <p role="status">
              Removed #{removed.number} {removed.name}
            </p>
            <Button isDisabled={busy} onClick={() => void restore(removed)}>
              Undo
            </Button>
          </Stack>
        )}
        {showRemoved && (
          <Stack gap={2}>
            <h3>Removed players</h3>
            {!archived.length && <p>No removed players.</p>}
            <List>
              {archived.map((player) => (
                <ListItem
                  key={player.id}
                  label={
                    <Text>
                      #{player.number} {player.name}
                    </Text>
                  }
                  endContent={
                    <Button
                      isDisabled={busy}
                      onClick={() => void restore(player)}
                    >
                      Restore
                    </Button>
                  }
                />
              ))}
            </List>
          </Stack>
        )}
        {dialog === "paste" ? (
          <PasteRosterDialog
            players={players}
            onAdd={roster.add}
            onClose={close}
          />
        ) : (
          dialog && (
            <AddPlayerDialog
              players={players}
              player={dialog === "add" ? undefined : dialog.player}
              restore={dialog !== "add" && dialog.mode === "restore"}
              onCancel={close}
              onSave={(entry) =>
                dialog === "add"
                  ? roster.add([entry])
                  : dialog.mode === "restore"
                    ? roster.restore(dialog.player, entry.number)
                    : roster.edit(dialog.player, entry)
              }
            />
          )
        )}
        <List>
          {players
            .toSorted((a, b) => a.number - b.number)
            .map((p) => (
              <ListItem
                key={p.id}
                label={
                  <Stack direction="horizontal" align="center" gap={1.5}>
                    <StackItem size="fill">
                      <Text>{p.name}</Text>
                    </StackItem>
                    {p.isGoalkeeper && (
                      <StackItem size="static">
                        <Token size="sm" color="teal" label="GK" />
                      </StackItem>
                    )}
                  </Stack>
                }
                startContent={<strong>#{p.number}</strong>}
                endContent={
                  <Stack direction="horizontal" gap={1}>
                    <Button
                      variant="ghost"
                      onClick={() => setDialog({ mode: "edit", player: p })}
                    >
                      Edit
                    </Button>
                    <Button
                      isDisabled={busy}
                      variant="ghost"
                      onClick={() => requestPlayerDeletion(p)}
                    >
                      Remove
                    </Button>
                  </Stack>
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
                <Text>
                  {formatPlayerLabelById(pair.playerAId, players)} ↔{" "}
                  {formatPlayerLabelById(pair.playerBId, players)}
                </Text>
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
          description={`Removing ${playerPendingDeletion?.name} also removes ${affectedPairCount} quick substitution ${affectedPairCount === 1 ? "pair" : "pairs"}. Restoring the player won’t restore the pairs.`}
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
