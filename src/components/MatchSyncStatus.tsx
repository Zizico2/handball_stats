"use client";
import { useMatchSync } from "@/components/MatchProvider";
import { isMatchSyncChipVisible } from "@/matchSync";

export function MatchSyncStatus() {
  const sync = useMatchSync();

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
