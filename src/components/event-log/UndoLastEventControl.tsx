"use client";

import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Stack } from "@astryxdesign/core/Stack";
import { useState } from "react";
import { Action as Button } from "@/components/ui/Court";

interface UndoLastEventControlProps {
  disabled: boolean;
  eventLabel: string | null;
  onConfirmUndo: () => void;
}

export function UndoLastEventControl({
  disabled,
  eventLabel,
  onConfirmUndo,
}: UndoLastEventControlProps) {
  const [isOpen, setIsOpen] = useState(false);
  const hasEvent = eventLabel != null;

  return (
    <Stack direction="horizontal" align="center" justify="between">
      <h2>Match Log</h2>
      <Button
        isDisabled={disabled || !hasEvent}
        aria-label={eventLabel ? `Undo: ${eventLabel}` : "Undo last event"}
        onClick={() => setIsOpen(true)}
      >
        Undo last event
      </Button>
      <AlertDialog
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        title="Undo last event?"
        description={eventLabel ?? ""}
        actionLabel="Undo event"
        onAction={() => {
          setIsOpen(false);
          onConfirmUndo();
        }}
      />
    </Stack>
  );
}
