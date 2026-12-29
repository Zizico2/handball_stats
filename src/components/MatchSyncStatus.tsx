"use client";

import { useAtomValue } from "jotai";
import { isMatchSyncChipVisible, matchSyncAtom } from "@/matchSyncAtom";

export function MatchSyncStatus() {
  const sync = useAtomValue(matchSyncAtom);

  if (!isMatchSyncChipVisible(sync)) {
    return null;
  }

  const label =
    sync.status === "saving"
      ? "Saving…"
      : sync.status === "saved"
        ? "Saved"
        : "Failed";

  return (
    <span
      aria-live="polite"
      data-testid="match-sync-status"
      data-status={sync.status}
    >
      {label}
    </span>
  );
}
