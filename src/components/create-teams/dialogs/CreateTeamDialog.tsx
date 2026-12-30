"use client";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useState } from "react";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";

interface CreateTeamDialogProps {
  existingTeamNames: Set<string>;
  isOpen: boolean;
  onCancel: () => void;
  onCreateTeam: (name: string) => void;
}

export function CreateTeamDialog({
  existingTeamNames,
  isOpen,
  onCancel,
  onCreateTeam,
}: CreateTeamDialogProps) {
  const [name, setName] = useState("");

  const trimmedName = name.trim();
  const hasDuplicateName = existingTeamNames.has(trimmedName.toLowerCase());

  const handleSubmit = () => {
    if (!trimmedName || hasDuplicateName) return;
    onCreateTeam(trimmedName);
    setName("");
  };

  const handleCancel = () => {
    setName("");
    onCancel();
  };

  return (
    <FullscreenModal isOpen={isOpen} onClose={handleCancel} title="Create Team">
      <TextInput
        label="Team Name"
        value={name}
        onChange={setName}
        onEnter={handleSubmit}
        hasAutoFocus
      />
      {hasDuplicateName && <p role="alert">Team name already exists</p>}{" "}
      <Button
        isDisabled={!trimmedName || hasDuplicateName}
        variant="primary"
        onClick={handleSubmit}
      >
        Create
      </Button>
    </FullscreenModal>
  );
}
