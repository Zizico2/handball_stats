"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { keepNewestClock } from "@/collections";
import { useMatch } from "@/components/MatchProvider";
import type { ClientId, MatchClock, MatchClockCommand } from "@/datamodel";
import {
  getStaleMatchConflictMessage,
  refreshActiveMatchCollections,
} from "@/lib/activeMatchSync";
import { activeHalf, elapsedMs, elapsedSeconds } from "@/lib/matchClock";
import { getServerNowMs } from "@/lib/serverTime";
import { sendMatchClockCommandMutation } from "@/sdk/client";
import { useAppCollections } from "@/useAppCollections";

const STOPPED: MatchClock = {
  phase: "notStarted",
  accumulatedMs: 0,
  runningSinceMs: null,
  firstHalfDurationMs: null,
  version: 0,
};

/** Displays a server clock, updating as each second of play completes. */
export function useMatchClock(clock: MatchClock | null, initialNowMs: number) {
  const current = clock ?? STOPPED;
  const { accumulatedMs, runningSinceMs } = current;
  const [nowMs, setNowMs] = useState(initialNowMs);

  useEffect(() => {
    if (runningSinceMs === null) return;
    let timeoutId: number;
    const tick = () => {
      const now = getServerNowMs();
      setNowMs(now);
      const elapsed = elapsedMs({ accumulatedMs, runningSinceMs }, now);
      timeoutId = window.setTimeout(tick, 1000 - (elapsed % 1000));
    };
    tick();
    return () => window.clearTimeout(timeoutId);
  }, [accumulatedMs, runningSinceMs]);

  const totalSeconds = elapsedSeconds(current, nowMs);
  return {
    activeHalf: activeHalf(current),
    elapsedSeconds: totalSeconds,
    isRunning: runningSinceMs !== null,
    minutes: Math.floor(totalSeconds / 60),
    seconds: totalSeconds % 60,
  };
}

const FAILURE_MESSAGES: Record<MatchClockCommand["type"], string> = {
  adjust: "Could not adjust the clock.",
  startFirstHalf: "Could not start the first half. Retry, or reload the match.",
  startHalftime: "Could not start halftime. Retry, or reload the match.",
  returnToFirstHalf:
    "Could not return to the first half. Retry, or reload the match.",
  startSecondHalf:
    "Could not start the second half. Retry, or reload the match.",
  pause: "Could not pause the clock. Retry, or reload the match.",
  resume: "Could not resume the clock. Retry, or reload the match.",
};

/** Sends clock commands one at a time and adopts the state each one returns. */
export function useMatchClockCommands(gameId: ClientId | null) {
  const { beginMatchSaving, markMatchSaved, markMatchFailed } =
    useMatch().actions;
  const { activeGameCollection, gameEventsCollection, gameLineupsCollection } =
    useAppCollections();
  const [isClockMutationPending, setIsClockMutationPending] = useState(false);
  const pendingRef = useRef(false);

  const sendCommand = useCallback(
    async (command: MatchClockCommand): Promise<boolean> => {
      if (!gameId || pendingRef.current) return false;
      pendingRef.current = true;
      setIsClockMutationPending(true);
      beginMatchSaving();

      try {
        const { activeGame, applied } = await sendMatchClockCommandMutation(
          gameId,
          command,
        );
        if (command.type === "returnToFirstHalf" && applied) {
          await Promise.all([
            gameEventsCollection.utils.refetch(),
            gameLineupsCollection.utils.refetch(),
          ]).catch((error: unknown) => {
            console.error(
              "Failed to refresh events after returning to first half",
              error,
            );
          });
        }
        if (activeGame) {
          await activeGameCollection.utils.writeUpsert(
            keepNewestClock(activeGameCollection.get(1), [activeGame]),
          );
        } else {
          await activeGameCollection.utils.refetch();
        }
        if (!applied) {
          await Promise.all([
            gameEventsCollection.utils.refetch(),
            gameLineupsCollection.utils.refetch(),
          ]);
        }
        markMatchSaved();
        return command.type !== "adjust" || applied;
      } catch (error) {
        const conflictMessage = getStaleMatchConflictMessage(error);
        if (conflictMessage) {
          await refreshActiveMatchCollections({
            activeGameCollection,
            gameEventsCollection,
            gameLineupsCollection,
          }).catch((reconcileError: unknown) => {
            console.error(
              "Failed to refresh match state after clock conflict",
              reconcileError,
            );
          });
          markMatchFailed(conflictMessage, null);
          return false;
        }
        console.error(`Match clock command failed: ${command.type}`, error);
        markMatchFailed(FAILURE_MESSAGES[command.type], () => {
          void sendCommand(command);
        });
        return false;
      } finally {
        pendingRef.current = false;
        setIsClockMutationPending(false);
      }
    },
    [
      activeGameCollection,
      beginMatchSaving,
      gameEventsCollection,
      gameId,
      gameLineupsCollection,
      markMatchFailed,
      markMatchSaved,
    ],
  );

  return { isClockMutationPending, sendCommand };
}
