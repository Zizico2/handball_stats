"use client";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState } from "react";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";

import { playerSchema } from "@/datamodel";

interface AddPlayerDialogProps {
  existingPlayerNumbers: Set<number>;
  isOpen: boolean;
  onAddPlayer: (name: string, number: number) => void;
  onCancel: () => void;
}

export function AddPlayerDialog({
  existingPlayerNumbers,
  isOpen,
  onAddPlayer,
  onCancel,
}: AddPlayerDialogProps) {
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");

  const trimmedName = name.trim();
  const parsedNumber = Number(number);
  const validNumber =
    /^\d+$/.test(number) && playerSchema.safeParse(parsedNumber).success;
  const hasDuplicateNumber = existingPlayerNumbers.has(parsedNumber);

  const handleSubmit = () => {
    if (!trimmedName || !validNumber || hasDuplicateNumber) {
      return;
    }

    onAddPlayer(trimmedName, parsedNumber);
    setName("");
    setNumber("");
  };

  const handleCancel = () => {
    setName("");
    setNumber("");
    onCancel();
  };

  const isValid = trimmedName !== "" && validNumber && !hasDuplicateNumber;

  return (
    <FullscreenModal isOpen={isOpen} onClose={handleCancel} title="Add Player">
      <TextInput
        label="Player Name"
        value={name}
        onChange={setName}
        hasAutoFocus
      />
      <TextInput
        label="Player Number"
        inputMode="numeric"
        value={number}
        onChange={setNumber}
        onEnter={handleSubmit}
      />
      {existingPlayerNumbers.has(parsedNumber) && (
        <p role="alert">Player number already exists</p>
      )}{" "}
      <Button isDisabled={!isValid} variant="primary" onClick={handleSubmit}>
        Add Player
      </Button>
    </FullscreenModal>
  );
}
