import { DetailedError } from "hono/client";
import type { AppCollections } from "@/collections";

export type MatchSyncCollections = Pick<
  AppCollections,
  "activeGameCollection" | "gameEventsCollection" | "gameLineupsCollection"
>;

export const STALE_EVENT_REMOVED_MESSAGE =
  "That event was already removed in another tab. Match state has been refreshed.";

/** Refetches active match state, events, and starting lineups together. */
export async function refreshActiveMatchCollections(
  collections: MatchSyncCollections,
): Promise<void> {
  await Promise.all([
    collections.activeGameCollection.utils.refetch(),
    collections.gameEventsCollection.utils.refetch(),
    collections.gameLineupsCollection.utils.refetch(),
  ]);
}

type VisibilityDocument = Pick<
  Document,
  "visibilityState" | "addEventListener" | "removeEventListener"
>;

type FocusWindow = Pick<Window, "addEventListener" | "removeEventListener">;

interface VisibilitySyncOptions {
  targetDocument?: VisibilityDocument;
  targetWindow?: FocusWindow;
  onError?: (error: unknown) => void;
}

/**
 * Refreshes active game state, events, and lineups whenever the page becomes
 * visible or regains focus, coalescing overlapping refresh triggers.
 */
export function subscribeActiveMatchVisibilityRefresh(
  collections: MatchSyncCollections,
  options: VisibilitySyncOptions = {},
): () => void {
  const targetDocument =
    options.targetDocument ??
    (typeof document !== "undefined" ? document : undefined);
  const targetWindow =
    options.targetWindow ??
    (typeof window !== "undefined" ? window : undefined);
  const onError =
    options.onError ??
    ((error: unknown) => {
      console.error("Failed to refresh match state on focus", error);
    });

  if (!targetDocument && !targetWindow) {
    return () => undefined;
  }

  let inFlight: Promise<void> | null = null;

  const triggerRefresh = () => {
    if (inFlight !== null) {
      return;
    }

    const pendingRefetches: Promise<unknown>[] = [];
    if (!collections.activeGameCollection.utils.isFetching) {
      pendingRefetches.push(collections.activeGameCollection.utils.refetch());
    }
    if (!collections.gameEventsCollection.utils.isFetching) {
      pendingRefetches.push(collections.gameEventsCollection.utils.refetch());
    }
    if (!collections.gameLineupsCollection.utils.isFetching) {
      pendingRefetches.push(collections.gameLineupsCollection.utils.refetch());
    }
    if (pendingRefetches.length === 0) {
      return;
    }

    inFlight = Promise.all(pendingRefetches)
      .then(() => undefined)
      .catch(onError)
      .finally(() => {
        inFlight = null;
      });
  };

  const handleVisibilityChange = () => {
    if (targetDocument?.visibilityState === "visible") {
      triggerRefresh();
    }
  };

  const handleFocus = () => {
    if (targetDocument?.visibilityState !== "hidden") {
      triggerRefresh();
    }
  };

  targetDocument?.addEventListener("visibilitychange", handleVisibilityChange);
  targetWindow?.addEventListener("focus", handleFocus);

  return () => {
    targetDocument?.removeEventListener(
      "visibilitychange",
      handleVisibilityChange,
    );
    targetWindow?.removeEventListener("focus", handleFocus);
  };
}

function extractDetailedErrorText(error: DetailedError): string {
  const data = error.detail?.data;
  if (typeof data === "string") {
    return data;
  }
  if (typeof data === "object" && data !== null) {
    if ("message" in data && typeof data.message === "string") {
      return data.message;
    }
    if ("error" in data && typeof data.error === "string") {
      return data.error;
    }
  }
  return error.message;
}

/**
 * Returns a clear, actionable message when an action failed because another tab
 * or device already changed the match state, or null for other errors.
 */
export function getStaleMatchConflictMessage(error: unknown): string | null {
  if (!(error instanceof DetailedError)) {
    return null;
  }

  const text = extractDetailedErrorText(error);

  if (error.statusCode === 409) {
    if (/suspension.*already.*ended/i.test(text)) {
      return "That suspension was already ended in another tab. Match state has been refreshed.";
    }
    if (/recorded half is no longer active/i.test(text)) {
      return "The match half changed in another tab. Match state has been refreshed.";
    }
    if (/starting lineup.*before a half starts/i.test(text)) {
      return "The half already started in another tab. Match state has been refreshed.";
    }
    if (/event was already removed/i.test(text)) {
      return STALE_EVENT_REMOVED_MESSAGE;
    }
    return "The match changed in another tab. Match state has been refreshed.";
  }

  if (error.statusCode === 400) {
    if (/match half is not active/i.test(text)) {
      return "The match phase changed in another tab. Match state has been refreshed.";
    }
    if (
      /suspension-ended event must reference an active suspension/i.test(text)
    ) {
      return "That suspension is no longer active. Match state has been refreshed.";
    }
  }

  return null;
}

export function isStaleMatchConflictError(error: unknown): boolean {
  return getStaleMatchConflictMessage(error) !== null;
}
