"use client";

import { useCallback, useEffect, useRef } from "react";
import { useMatch } from "@/components/MatchProvider";
import type { ActiveGame, ClientId } from "@/datamodel";
import { subscribeActiveMatchVisibilityRefresh } from "@/lib/activeMatchSync";
import {
  initialActiveGameControlsState,
  type MatchStatus,
  resolvePrimaryClockAction,
} from "@/lib/matchControls";

import { useAppCollections } from "@/useAppCollections";
import { useMatchClock, useMatchClockCommands } from "@/useMatchClock";

interface UseActiveGameControlsParams {
  activeGameData: ActiveGame | null;
  eventCount: number;
  firstHalfStartingPlayerIds: ClientId[];
  scoreLine: string;
  secondHalfStartingPlayerIds: ClientId[];
  matchStatus: MatchStatus | null;
  teamName: string | null;
  initialNowMs: number;
}

export function useActiveGameControls({
  activeGameData,
  eventCount,
  firstHalfStartingPlayerIds,
  scoreLine,
  secondHalfStartingPlayerIds,
  matchStatus,
  teamName,
  initialNowMs,
}: UseActiveGameControlsParams) {
  const { beginMatchSaving, markMatchSaved, markMatchFailed } =
    useMatch().actions;
  const setActiveGameControls = useMatch().setControls;
  const endMatchPendingRef = useRef(false);
  const { activeGameCollection, gameEventsCollection, gameLineupsCollection } =
    useAppCollections();

  const { activeHalf, elapsedSeconds, isRunning, minutes, seconds } =
    useMatchClock(activeGameData?.clock ?? null, initialNowMs);
  const { isClockMutationPending, sendCommand } = useMatchClockCommands(
    activeGameData?.gameId ?? null,
  );

  const startFirstHalf = useCallback(() => {
    void sendCommand({ type: "startFirstHalf" });
  }, [sendCommand]);
  const startHalftime = useCallback(
    () => sendCommand({ type: "startHalftime" }),
    [sendCommand],
  );
  const returnToFirstHalf = useCallback(
    () => sendCommand({ type: "returnToFirstHalf" }),
    [sendCommand],
  );
  const startSecondHalf = useCallback(() => {
    void sendCommand({ type: "startSecondHalf" });
  }, [sendCommand]);
  const togglePause = useCallback(() => {
    if (activeHalf) {
      void sendCommand({
        type: isRunning ? "pause" : "resume",
        half: activeHalf,
      });
    }
  }, [activeHalf, isRunning, sendCommand]);

  // Refresh active-game state, events, and lineups whenever this tab becomes
  // visible or regains focus so multi-tab edits appear immediately.
  useEffect(
    () =>
      subscribeActiveMatchVisibilityRefresh({
        activeGameCollection,
        gameEventsCollection,
        gameLineupsCollection,
      }),
    [activeGameCollection, gameEventsCollection, gameLineupsCollection],
  );

  const handleEndMatch = useCallback(async () => {
    if (!activeGameData || endMatchPendingRef.current) {
      return false;
    }

    endMatchPendingRef.current = true;
    beginMatchSaving();

    try {
      const transaction = activeGameCollection.delete(activeGameData.id);
      try {
        await transaction.when("settled");
      } catch (error) {
        await activeGameCollection.utils.refetch();
        if (activeGameCollection.get(activeGameData.id) !== undefined) {
          throw error;
        }
      }

      markMatchSaved();
      return true;
    } catch (error) {
      console.error("Failed to end match", error);
      markMatchFailed(
        "Could not end the match. Retry, or reload the match.",
        () => {
          void handleEndMatch();
        },
      );
      return false;
    } finally {
      endMatchPendingRef.current = false;
    }
  }, [
    activeGameCollection,
    activeGameData,
    markMatchSaved,
    markMatchFailed,
    beginMatchSaving,
  ]);

  useEffect(() => {
    const disableStartFirstHalf = firstHalfStartingPlayerIds.length === 0;
    const disableStartSecondHalf = secondHalfStartingPlayerIds.length === 0;
    const primary = resolvePrimaryClockAction({
      hasActiveGame: activeGameData !== null,
      matchStatus,
      isRunning,
      isClockMutationPending,
      disableStartFirstHalf,
      disableStartSecondHalf,
    });

    setActiveGameControls({
      hasActiveGame: activeGameData !== null,
      matchStatus,
      isRunning,
      isClockMutationPending,
      disableStartFirstHalf,
      disableStartSecondHalf,
      teamName,
      gameId: activeGameData?.gameId ?? null,
      clockMinutes: minutes,
      clockSeconds: seconds,
      scoreLine,
      eventCount,
      primaryClockAction: primary.action,
      primaryClockActionLabel: primary.label,
      primaryClockActionDisabled: primary.disabled,
      onEndMatch: handleEndMatch,
      onStartFirstHalf: startFirstHalf,
      onStartSecondHalf: startSecondHalf,
      onStartHalftime: startHalftime,
      onReturnToFirstHalf: returnToFirstHalf,
      clockVersion: activeGameData?.clock.version ?? 0,
      onAdjustClock: sendCommand,
      onTogglePause: togglePause,
    });

    return () => {
      setActiveGameControls(initialActiveGameControlsState);
    };
  }, [
    activeGameData,
    eventCount,
    scoreLine,
    handleEndMatch,
    isClockMutationPending,
    isRunning,
    matchStatus,
    minutes,
    firstHalfStartingPlayerIds.length,
    returnToFirstHalf,
    secondHalfStartingPlayerIds.length,
    seconds,
    setActiveGameControls,
    startFirstHalf,
    startHalftime,
    startSecondHalf,
    teamName,
    sendCommand,
    togglePause,
  ]);

  return {
    activeHalf,
    eventElapsedSeconds: elapsedSeconds,
    handleEndMatch,
    isRunning,
    minutes,
    seconds,
  };
}
