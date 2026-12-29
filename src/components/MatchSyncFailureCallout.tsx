"use client";
import { useMatchSync } from "@/components/MatchProvider";

import { AlertCallout, AlertCalloutButton } from "@/components/ui/AlertCallout";

export function MatchSyncFailureCallout() {
  const sync = useMatchSync();

  if (sync.status !== "failed" || sync.message === null) {
    return null;
  }

  return (
    <div data-testid="match-sync-failure">
      <AlertCallout
        variant="danger"
        action={
          sync.retry ? (
            <AlertCalloutButton onPress={sync.retry}>Retry</AlertCalloutButton>
          ) : undefined
        }
      >
        {sync.message}
      </AlertCallout>
    </div>
  );
}
