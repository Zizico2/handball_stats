"use client";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState } from "react";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";
import { newPlayerNumberSchema, type TeamPlayer } from "@/datamodel";
import type { RosterEntry } from "@/lib/roster/parseRosterText";

export function AddPlayerDialog({
  player,
  restore = false,
  players,
  onSave,
  onCancel,
}: {
  player?: TeamPlayer;
  restore?: boolean;
  players: TeamPlayer[];
  onSave: (entry: RosterEntry) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(player?.name ?? "");
  const [number, setNumber] = useState(player?.number.toString() ?? "");
  const [isGoalkeeper, setIsGoalkeeper] = useState(
    player?.isGoalkeeper ?? false,
  );
  const [added, setAdded] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const parsed = Number(number);
  const duplicate =
    number !== "" &&
    players.some((p) => p.id !== player?.id && p.number === parsed);
  const valid =
    name.trim() !== "" &&
    /^\d+$/.test(number) &&
    newPlayerNumberSchema.safeParse(parsed).success &&
    !duplicate;
  async function submit(again: boolean) {
    if (!valid || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await onSave({ name: name.trim(), number: parsed, isGoalkeeper });
      if (!again) {
        onCancel();
        return;
      }
      setNumber("");
      setName("");
      setIsGoalkeeper(false);
      setAdded(`Added #${parsed} ${name.trim()}`);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  const title = restore
    ? "Restore player"
    : player
      ? "Edit player"
      : "Add Player";
  return (
    <FullscreenModal
      isOpen
      onClose={() => {
        if (!saving) onCancel();
      }}
      title={title}
    >
      {added && <p role="status">{added}</p>}
      {restore ? (
        <strong>{name}</strong>
      ) : (
        <TextInput
          key={added}
          label="Player Name"
          value={name}
          onChange={setName}
          isReadOnly={saving}
          hasAutoFocus
        />
      )}
      <TextInput
        label="Player Number"
        inputMode="numeric"
        value={number}
        onChange={setNumber}
        isReadOnly={saving}
        hasAutoFocus={restore}
        onEnter={() => void submit(!player)}
      />
      {!restore && (
        <CheckboxInput
          label="Goalkeeper"
          value={isGoalkeeper}
          onChange={setIsGoalkeeper}
          isReadOnly={saving}
        />
      )}
      {duplicate && (
        <p role="alert">That shirt number is taken. Choose another number.</p>
      )}
      {failed && !duplicate && (
        <p role="alert">
          Couldn’t save this player. Check the roster and try again.
        </p>
      )}
      {player && !restore && <p>Changes apply to future matches only.</p>}
      {!player && (
        <Button
          variant="primary"
          isDisabled={!valid || saving}
          onClick={() => void submit(true)}
        >
          Save &amp; add another
        </Button>
      )}
      <Button
        variant={player ? "primary" : "secondary"}
        isDisabled={!valid || saving}
        onClick={() => void submit(false)}
      >
        {restore ? "Restore player" : player ? "Save changes" : "Save & close"}
      </Button>
    </FullscreenModal>
  );
}
