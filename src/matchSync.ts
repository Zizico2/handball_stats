export type MatchSyncStatus = "idle" | "saving" | "saved" | "failed";

export interface MatchSyncState {
  status: MatchSyncStatus;
  /** True only after Saving… has been delayed long enough to show in the header. */
  savingVisible: boolean;
  message: string | null;
  retry: (() => void) | null;
}

export const initialMatchSyncState: MatchSyncState = {
  status: "idle",
  savingVisible: false,
  message: null,
  retry: null,
};

/** Delay before the header shows Saving… (guards still flip immediately). */
export const SAVING_DELAY_MS = 300;
/** How long Saved stays visible after a slow (chip-shown) success. */
export const SAVED_FLASH_MS = 1500;

/** Whether MatchSyncStatus should render for this state. */
export function isMatchSyncChipVisible(sync: MatchSyncState): boolean {
  return (
    (sync.status === "saving" && sync.savingVisible) ||
    sync.status === "saved" ||
    sync.status === "failed"
  );
}

/**
 * Whether a live mutation is still unresolved and should block further match
 * edits. Reconciled non-retryable conflicts (`retry === null`) inform the user
 * without locking them out of the refreshed match.
 */
export function hasUnresolvedMatchMutation(sync: MatchSyncState): boolean {
  return (
    sync.status === "saving" ||
    (sync.status === "failed" && sync.retry !== null)
  );
}

import { type ActorRefFrom, assign, setup } from "xstate";

type SyncEvent =
  | { type: "save" | "success" | "clear" }
  | { type: "failure"; message: string; retry: MatchSyncState["retry"] };
export const syncMachine = setup({
  types: { context: {} as MatchSyncState, events: {} as SyncEvent },
}).createMachine({
  initial: "idle",
  context: initialMatchSyncState,
  on: {
    save: { target: ".saving", reenter: true },
    clear: ".idle",
    failure: {
      target: ".failed",
      actions: assign(({ event }) => ({
        status: "failed" as const,
        savingVisible: false,
        message: event.message,
        retry: event.retry,
      })),
    },
  },
  states: {
    idle: { entry: assign(() => initialMatchSyncState) },
    saving: {
      entry: assign(() => ({
        ...initialMatchSyncState,
        status: "saving" as const,
      })),
      after: {
        [SAVING_DELAY_MS]: { actions: assign({ savingVisible: true }) },
      },
      on: {
        success: [
          { guard: ({ context }) => context.savingVisible, target: "saved" },
          { target: "idle" },
        ],
      },
    },
    saved: {
      entry: assign({ status: "saved", savingVisible: false }),
      after: { [SAVED_FLASH_MS]: "idle" },
    },
    failed: {},
  },
});
export function syncActions(actor: ActorRefFrom<typeof syncMachine>) {
  return {
    beginMatchSaving: () => actor.send({ type: "save" }),
    markMatchSaved: () => actor.send({ type: "success" }),
    markMatchFailed: (message: string, retry: MatchSyncState["retry"] = null) =>
      actor.send({ type: "failure", message, retry }),
    clearMatchSync: () => actor.send({ type: "clear" }),
  };
}
