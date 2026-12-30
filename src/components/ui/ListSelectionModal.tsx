"use client";

import { Grid } from "@astryxdesign/core/Grid";
import type { ReactNode } from "react";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "./FullscreenModal";

export interface ListSelectionOption<T> {
  text: string;
  label?: ReactNode;
  key: string;
  value: T;
  group?: string;
  disabled?: boolean;
}

export function ListSelectionModal<T>({
  isOpen,
  title,
  options,
  onPickOption,
}: {
  isOpen: boolean;
  title: string;
  options: ListSelectionOption<T>[];
  onPickOption: (option: T | null) => void;
}) {
  return (
    <FullscreenModal
      isOpen={isOpen}
      title={title}
      onClose={() => onPickOption(null)}
    >
      <Grid columns={2} gap={2}>
        {options.map((option) => (
          <Button
            tile
            key={option.key}
            isDisabled={option.disabled}
            onClick={() => onPickOption(option.value)}
          >
            {option.label ?? option.text}
          </Button>
        ))}
      </Grid>
    </FullscreenModal>
  );
}
