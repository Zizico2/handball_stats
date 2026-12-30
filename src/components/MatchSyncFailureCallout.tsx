"use client";
import { Stack } from "@astryxdesign/core/Stack";
import { useMatch, useMatchSync } from "@/components/MatchProvider";

import { AlertCallout, AlertCalloutButton } from "@/components/ui/AlertCallout";

export function MatchSyncFailureCallout() {
  const sync = useMatchSync();
  const { clearMatchSync } = useMatch().actions;

  if (sync.status !== "failed" || sync.message === null) {
    return null;
  }

  return (
    <Stack data-testid="match-sync-failure">
      <AlertCallout
        variant="danger"
        action={
          sync.retry ? (
            <AlertCalloutButton onPress={sync.retry}>Retry</AlertCalloutButton>
          ) : (
            <AlertCalloutButton onPress={clearMatchSync}>
              Dismiss
            </AlertCalloutButton>
          )
        }
      >
        {sync.message}
      </AlertCallout>
    </Stack>
  );
}
