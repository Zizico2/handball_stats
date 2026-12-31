"use client";

import { Grid } from "@astryxdesign/core/Grid";
import { useMachine } from "@xstate/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fromPromise } from "xstate";
import { ActiveGameEventDialogs } from "@/components/active-game/ActiveGameEventDialogs";
import { ActiveGameView } from "@/components/active-game/ActiveGameView";
import { EditEventDialog } from "@/components/active-game/dialogs/EditEventDialog";
import {
  type PlayerQuickAction,
  PlayerQuickActionDialog,
} from "@/components/active-game/dialogs/PlayerQuickActionDialog";
import { SuspensionWarningDialog } from "@/components/active-game/dialogs/SuspensionWarningDialog";
import { useActiveGameControls } from "@/components/active-game/hooks/useActiveGameControls";
import { useActiveGameData } from "@/components/active-game/hooks/useActiveGameData";
import {
  type ActiveSuspension,
  getTimedActiveSuspensions,
  suspensionsForPlayer,
} from "@/components/active-game/utils/activeSuspensions";
import {
  awaitPlayerEventDeletionPersistence,
  awaitPlayerEventPersistence,
  insertPlayerEvent,
} from "@/components/active-game/utils/insertPlayerEvent";
import {
  formatUndoEventLabel,
  getLastUndoableEvent,
} from "@/components/active-game/utils/lastUndoableEvent";
import { useMatch, useMatchSync } from "@/components/MatchProvider";
import { Action as Button, Picker, PlayerLabel } from "@/components/ui/Court";
import {
  type ClientId,
  type EventGroup,
  type EventStamp,
  type PatchPlayerEventBody,
  type PlayerEvent,
  type PlayerEventDraft,
  playerEventSchema,
  type TeamPlayer,
} from "@/datamodel";
import { eventMachine } from "@/event_form_fsm";
import { usePlayerLabelMap } from "@/hooks/usePlayerLabelMap";
import {
  getStaleMatchConflictMessage,
  refreshActiveMatchCollections,
  STALE_EVENT_REMOVED_MESSAGE,
} from "@/lib/activeMatchSync";
import { createClientId } from "@/lib/clientId";
import { countGoals } from "@/lib/display/countGoals";
import { matchScore, scoreLine } from "@/lib/display/score";
import {
  formatDisqualifiedPlayerMessage,
  getDisqualifiedParticipantId,
} from "@/lib/disqualifiedPlayers";
import { hasUnresolvedMatchMutation } from "@/matchSync";
import { updatePlayerEventMutation } from "@/sdk/client";
import { useAppCollections } from "@/useAppCollections";
import type { DeepPartial } from "@/utils";

const ON_COURT_ATTRIBUTED_EVENTS = new Set<PlayerEvent["eventType"]>([
  "shot",
  "provoked7meter",
  "provoked2min",
  "travelling",
  "dribbleFault",
  "forcing",
  "lostBall",
  "interception",
  "sevenMeterConceded",
  "oneOnOneLost",
  "blockedShot",
  "offensiveFoul",
]);

interface PendingExternalSuspensionAction {
  allowEnd: boolean;
  stamp?: EventStamp;
  label: string;
  onCancel: () => void;
  onContinue: () => void;
  suspensions: ActiveSuspension[];
}

function voiceDraftToPlayerEvent(
  draft: PlayerEventDraft,
  stamp: EventStamp,
  players: TeamPlayer[],
): PlayerEvent {
  const idByNumber = new Map(
    players.map((player) => [player.number, player.id]),
  );
  const resolvePlayerId = (number: number) => {
    const id = idByNumber.get(number);
    if (!id) {
      throw new Error(`Player #${number} is not on the match roster.`);
    }
    return id;
  };

  const base = {
    id: createClientId(),
    sequence: null,
    playerId: resolvePlayerId(draft.player),
    ...stamp,
  };

  if (draft.eventType === "substitution") {
    return {
      ...base,
      eventType: draft.eventType,
      eventGroup: draft.eventGroup,
      event: { playerInId: resolvePlayerId(draft.event.playerIn) },
    };
  }

  if (draft.eventType === "twoMinuteSuspension") {
    return {
      ...base,
      eventType: draft.eventType,
      eventGroup: draft.eventGroup,
      event: { servedById: resolvePlayerId(draft.event.servedBy) },
    };
  }

  if (draft.eventType === "twoMinuteSuspensionEnded") {
    return {
      ...base,
      eventType: draft.eventType,
      eventGroup: draft.eventGroup,
      event: draft.event,
    };
  }

  if (draft.eventType === "shot") {
    return {
      ...base,
      eventType: draft.eventType,
      eventGroup: draft.eventGroup,
      event: draft.event,
    };
  }

  return playerEventSchema.parse({
    ...base,
    eventType: draft.eventType,
    eventGroup: draft.eventGroup,
  });
}

function ActiveGame({ initialNowMs }: { initialNowMs: number }) {
  const { beginMatchSaving, markMatchSaved, markMatchFailed } =
    useMatch().actions;
  const [starting7DialogOpen, setStarting7DialogOpen] = useState(false);
  const [quickSubDialogOpen, setQuickSubDialogOpen] = useState(false);
  const [isSavingStarting7, setIsSavingStarting7] = useState(false);
  const [isSavingQuickSub, setIsSavingQuickSub] = useState(false);
  const [isUndoingLastEvent, setIsUndoingLastEvent] = useState(false);
  const [isEditingEvent, setIsEditingEvent] = useState(false);
  const [editingEventId, setEditingEventId] = useState<ClientId | null>(null);
  const [quickPlayerAction, setQuickPlayerAction] = useState<{
    player: TeamPlayer;
    stamp: EventStamp;
  } | null>(null);
  const [benchPrompt, setBenchPrompt] = useState<{
    playerId: ClientId;
    stamp: EventStamp;
  } | null>(null);
  const [benchSubPickerOpen, setBenchSubPickerOpen] = useState(false);
  const [lastUndone, setLastUndone] = useState<{
    event: PlayerEvent;
    summary: string;
  } | null>(null);

  const [pendingExternalSuspensionAction, setPendingExternalSuspensionAction] =
    useState<PendingExternalSuspensionAction | null>(null);
  const [endingExternalSuspensionId, setEndingExternalSuspensionId] = useState<
    string | null
  >(null);
  const matchSync = useMatchSync();
  const collections = useAppCollections();

  const {
    activeGame,
    activeGameData,
    activeGameEvents,
    activePlayerIds,
    activeSuspensions,
    currentHalfForStarting,
    disqualifiedPlayerIds,
    firstHalfStartingPlayerIds,
    matchStatus,
    secondHalfStartingPlayerIds,
    selectedTeamPlayers,
    startingPlayerIds,
    teamName,
    teamQuickSubPairs,
  } = useActiveGameData();

  const score = matchScore(
    countGoals(activeGameEvents),
    activeGameData?.matchEvents,
  );
  const { activeHalf, eventElapsedSeconds, minutes, seconds } =
    useActiveGameControls({
      activeGameData,
      eventCount:
        activeGameEvents.length + (activeGameData?.matchEvents?.length ?? 0),
      firstHalfStartingPlayerIds,
      scoreLine: scoreLine(teamName ?? "Us", activeGameData ?? {}, score),
      secondHalfStartingPlayerIds,
      matchStatus,
      teamName,
      initialNowMs,
    });

  const { getPlayerLabel } = usePlayerLabelMap(selectedTeamPlayers);

  const benchCheckRef = useRef({
    activePlayerIds,
    disqualifiedPlayerIds,
  });
  benchCheckRef.current = { activePlayerIds, disqualifiedPlayerIds };

  useEffect(() => {
    if (!benchPrompt) return;
    if (
      activePlayerIds.has(benchPrompt.playerId) ||
      disqualifiedPlayerIds.has(benchPrompt.playerId) ||
      activeGameData?.gameId !== benchPrompt.stamp.game_id ||
      activeHalf !== benchPrompt.stamp.half
    ) {
      setBenchPrompt(null);
      setBenchSubPickerOpen(false);
    }
  }, [
    activeGameData?.gameId,
    activeHalf,
    activePlayerIds,
    benchPrompt,
    disqualifiedPlayerIds,
  ]);

  useEffect(() => {
    if (!lastUndone) return;
    if (
      activeGameData?.gameId !== lastUndone.event.game_id ||
      activeHalf !== lastUndone.event.half
    ) {
      setLastUndone(null);
      return;
    }
    const timer = setTimeout(() => setLastUndone(null), 6000);
    return () => clearTimeout(timer);
  }, [activeGameData?.gameId, activeHalf, lastUndone]);

  const lastUndoableEvent = getLastUndoableEvent(activeGameEvents);
  const undoEventLabel =
    lastUndoableEvent == null
      ? null
      : formatUndoEventLabel(lastUndoableEvent, getPlayerLabel);

  const [state, send, eventActor] = useMachine(
    eventMachine.provide({
      actors: {
        persistEvent: fromPromise(
          async ({ input }: { input: DeepPartial<PlayerEvent> }) => {
            beginMatchSaving();
            try {
              const tx = insertPlayerEvent(collections, input);
              await awaitPlayerEventPersistence(collections, tx);
              markMatchSaved();
              setLastUndone(null);
              const {
                activePlayerIds: currentActive,
                disqualifiedPlayerIds: currentDq,
              } = benchCheckRef.current;
              if (
                ON_COURT_ATTRIBUTED_EVENTS.has(tx.event.eventType) &&
                currentActive.size > 0 &&
                !currentActive.has(tx.event.playerId) &&
                !currentDq.has(tx.event.playerId)
              ) {
                setBenchPrompt({
                  playerId: tx.event.playerId,
                  stamp: {
                    game_id: tx.event.game_id,
                    half: tx.event.half,
                    ellapsed_seconds: tx.event.ellapsed_seconds,
                  },
                });
              }
            } catch (error) {
              const conflictMessage = getStaleMatchConflictMessage(error);
              if (conflictMessage) {
                markMatchFailed(conflictMessage, null);
                return;
              }
              console.error("Failed to persist player event", error);
              throw error;
            }
          },
        ),
      },
    }),
  );

  useEffect(() => {
    if (!state.matches("persistFailed")) {
      return;
    }

    markMatchFailed("Could not save the event. Please try again.", () => {
      send({ type: "RETRY" });
    });
  }, [state, send, markMatchFailed]);

  const isPersistingEvent =
    state.matches("finished") || state.matches("persistFailed");

  const endSuspensionAndContinue = useCallback(
    async (
      suspension: ActiveSuspension,
      stamp?: EventStamp,
      eventId = createClientId(),
    ) => {
      if (
        !activeGameData ||
        !activeHalf ||
        (stamp &&
          (stamp.game_id !== activeGameData.gameId ||
            stamp.half !== activeHalf))
      ) {
        return false;
      }

      beginMatchSaving();
      try {
        const tx = insertPlayerEvent(collections, {
          id: eventId,
          playerId: suspension.offenderId,
          game_id: activeGameData.gameId,
          ellapsed_seconds: stamp?.ellapsed_seconds ?? eventElapsedSeconds,
          half: activeHalf,
          eventType: "twoMinuteSuspensionEnded",
          eventGroup: "sanction",
          event: { suspensionId: suspension.id },
        });
        await awaitPlayerEventPersistence(collections, tx);
        markMatchSaved();
        return true;
      } catch (error) {
        const conflictMessage = getStaleMatchConflictMessage(error);
        if (conflictMessage) {
          setPendingExternalSuspensionAction(null);
          markMatchFailed(conflictMessage, null);
          return false;
        }
        console.error("Failed to end suspension", error);
        markMatchFailed(
          "Could not end the suspension. Retry, or reload the match.",
          () => {
            void endSuspensionAndContinue(suspension, stamp, eventId);
          },
        );
        return false;
      }
    },
    [
      activeGameData,
      activeHalf,
      collections,
      eventElapsedSeconds,
      beginMatchSaving,
      markMatchSaved,
      markMatchFailed,
    ],
  );

  const handleStartEvent = (eventGroup: EventGroup) => {
    if (!activeGame.data || !activeHalf) {
      return;
    }

    if (matchSync.status === "saving" || isPersistingEvent) {
      return;
    }

    if (eventGroup === "substitution") {
      setQuickSubDialogOpen(true);
      return;
    }

    send({
      type: "START",
      eventGroup,
      ellapsed_seconds: eventElapsedSeconds,
      game_id: activeGame.data.gameId,
      id: createClientId(),
      half: activeHalf,
    });
  };

  const handleQuickGoal = () => {
    if (!activeGame.data || !activeHalf) {
      return;
    }
    if (matchSync.status === "saving" || isPersistingEvent) {
      return;
    }
    send({
      type: "START_QUICK_GOAL",
      ellapsed_seconds: eventElapsedSeconds,
      game_id: activeGame.data.gameId,
      id: createClientId(),
      half: activeHalf,
    });
  };

  const handleSelectOnCourtPlayer = (player: TeamPlayer) => {
    if (!activeGameData || !activeHalf) return;
    if (matchSync.status === "saving" || isPersistingEvent) return;
    if (disqualifiedPlayerIds.has(player.id)) return;
    setQuickPlayerAction({
      player,
      stamp: {
        game_id: activeGameData.gameId,
        half: activeHalf,
        ellapsed_seconds: eventElapsedSeconds,
      },
    });
  };

  const handlePlayerQuickAction = (
    playerId: ClientId,
    action: PlayerQuickAction,
  ) => {
    if (!quickPlayerAction) return;
    const { stamp } = quickPlayerAction;
    setQuickPlayerAction(null);

    if (action.kind === "quickGoal") {
      send({
        type: "COMMIT",
        playerEvent: {
          id: createClientId(),
          sequence: null,
          playerId,
          ...stamp,
          eventType: "shot",
          eventGroup: "attack",
          event: { goal: true, direction: "OnTarget", position: null },
        },
      });
      return;
    }
    if (action.kind === "lostBall") {
      send({
        type: "COMMIT",
        playerEvent: {
          id: createClientId(),
          sequence: null,
          playerId,
          ...stamp,
          eventType: "lostBall",
          eventGroup: "attack",
        },
      });
      return;
    }
    if (action.kind === "detailedShot") {
      send({
        type: "START_WITH_PLAYER",
        eventGroup: "attack",
        eventType: "shot",
        playerId,
        id: createClientId(),
        ...stamp,
      });
      return;
    }
    if (action.kind === "subOut") {
      send({
        type: "START_WITH_PLAYER",
        eventGroup: "substitution",
        eventType: "substitution",
        playerId,
        id: createClientId(),
        ...stamp,
      });
      return;
    }
    if (action.kind === "twoMinuteSuspension") {
      send({
        type: "START_WITH_PLAYER",
        eventGroup: "sanction",
        eventType: "twoMinuteSuspension",
        playerId,
        id: createClientId(),
        ...stamp,
      });
      return;
    }
    if (action.kind === "moreAttack") {
      send({
        type: "START_WITH_PLAYER",
        eventGroup: "attack",
        playerId,
        id: createClientId(),
        ...stamp,
      });
      return;
    }
    if (action.kind === "moreDefense") {
      send({
        type: "START_WITH_PLAYER",
        eventGroup: "defense",
        playerId,
        id: createClientId(),
        ...stamp,
      });
    }
  };

  const handleSaveStarting7 = useCallback(
    async (
      playerIds: ClientId[],
      eventIds: ClientId[] = playerIds.map(() => createClientId()),
    ) => {
      if (!activeGameData || isSavingStarting7) {
        return;
      }

      setIsSavingStarting7(true);
      beginMatchSaving();

      try {
        const existingStarting = activeGameEvents.filter(
          (event) =>
            event.eventType === "startingPlayer" &&
            event.half === currentHalfForStarting,
        );

        const deleteTxs = existingStarting.map((event) =>
          collections.playerEventsCollection.delete(event.id),
        );
        await Promise.all(
          deleteTxs.map((tx, index) =>
            awaitPlayerEventDeletionPersistence(
              collections,
              tx,
              existingStarting[index].id,
            ),
          ),
        );

        const insertTxs = playerIds.map((playerId, index) =>
          insertPlayerEvent(collections, {
            id: eventIds[index],
            playerId,
            game_id: activeGameData.gameId,
            ellapsed_seconds: 0,
            half: currentHalfForStarting,
            eventType: "startingPlayer",
            eventGroup: "substitution",
          }),
        );

        await Promise.all(
          insertTxs.map((tx) => awaitPlayerEventPersistence(collections, tx)),
        );

        markMatchSaved();
        setStarting7DialogOpen(false);
      } catch (error) {
        const conflictMessage = getStaleMatchConflictMessage(error);
        if (conflictMessage) {
          setStarting7DialogOpen(false);
          markMatchFailed(conflictMessage, null);
          return;
        }
        console.error("Failed to save starting lineup", error);
        markMatchFailed(
          "Could not save the starting lineup. Please try again.",
          () => {
            void handleSaveStarting7(playerIds, eventIds);
          },
        );
      } finally {
        setIsSavingStarting7(false);
      }
    },
    [
      activeGameData,
      activeGameEvents,
      collections,
      currentHalfForStarting,
      isSavingStarting7,
      beginMatchSaving,
      markMatchFailed,
      markMatchSaved,
    ],
  );

  const handleQuickSub = useCallback(
    async (
      playerOutId: ClientId,
      playerInId: ClientId,
      eventId: ClientId = createClientId(),
      stampOverride?: EventStamp,
    ) => {
      if (
        !activeHalf ||
        activeGame.data == null ||
        isSavingQuickSub ||
        activeGameData == null
      ) {
        return;
      }

      setIsSavingQuickSub(true);
      beginMatchSaving();

      try {
        const tx = insertPlayerEvent(collections, {
          id: eventId,
          playerId: playerOutId,
          game_id: stampOverride?.game_id ?? activeGameData.gameId,
          ellapsed_seconds:
            stampOverride?.ellapsed_seconds ?? eventElapsedSeconds,
          half: stampOverride?.half ?? activeHalf,
          eventType: "substitution",
          eventGroup: "substitution",
          event: { playerInId },
        });
        await awaitPlayerEventPersistence(collections, tx);
        markMatchSaved();
        setQuickSubDialogOpen(false);
        setBenchSubPickerOpen(false);
        setBenchPrompt((current) =>
          current?.playerId === playerInId ? null : current,
        );
      } catch (error) {
        const conflictMessage = getStaleMatchConflictMessage(error);
        if (conflictMessage) {
          setQuickSubDialogOpen(false);
          setBenchSubPickerOpen(false);
          markMatchFailed(conflictMessage, null);
          return;
        }
        console.error("Failed to save substitution", error);
        markMatchFailed(
          "Could not save the substitution. Please try again.",
          () => {
            void handleQuickSub(
              playerOutId,
              playerInId,
              eventId,
              stampOverride,
            );
          },
        );
      } finally {
        setIsSavingQuickSub(false);
      }
    },
    [
      activeGame.data,
      activeGameData,
      activeHalf,
      eventElapsedSeconds,
      isSavingQuickSub,
      collections,
      markMatchSaved,
      markMatchFailed,
      beginMatchSaving,
    ],
  );

  const handleQuickSubAttempt = useCallback(
    (
      playerOutId: ClientId,
      playerInId: ClientId,
      stampOverride?: EventStamp,
    ) => {
      if (
        disqualifiedPlayerIds.has(playerOutId) ||
        disqualifiedPlayerIds.has(playerInId)
      ) {
        return;
      }
      const suspensions = suspensionsForPlayer(activeSuspensions, playerInId);
      if (suspensions.length > 0) {
        setPendingExternalSuspensionAction({
          allowEnd: activeHalf !== null,
          stamp:
            stampOverride ??
            (activeHalf && activeGameData
              ? {
                  game_id: activeGameData.gameId,
                  half: activeHalf,
                  ellapsed_seconds: eventElapsedSeconds,
                }
              : undefined),
          label: getPlayerLabel(playerInId),
          onCancel: () => {
            setQuickSubDialogOpen(false);
            setBenchSubPickerOpen(false);
          },
          onContinue: () => {
            void handleQuickSub(
              playerOutId,
              playerInId,
              undefined,
              stampOverride,
            );
          },
          suspensions,
        });
        return;
      }
      void handleQuickSub(playerOutId, playerInId, undefined, stampOverride);
    },
    [
      activeGameData,
      eventElapsedSeconds,
      activeHalf,
      activeSuspensions,
      disqualifiedPlayerIds,
      getPlayerLabel,
      handleQuickSub,
    ],
  );

  const handlePickManually = () => {
    if (!activeGame.data || !activeHalf) {
      return;
    }

    setQuickSubDialogOpen(false);
    send({
      type: "START",
      eventGroup: "substitution",
      ellapsed_seconds: eventElapsedSeconds,
      game_id: activeGame.data.gameId,
      id: createClientId(),
      half: activeHalf,
    });
  };

  const handleStarting7Attempt = useCallback(
    (playerIds: ClientId[]) => {
      if (playerIds.some((playerId) => disqualifiedPlayerIds.has(playerId))) {
        return;
      }
      const suspensions = activeSuspensions.filter(
        (suspension) =>
          playerIds.includes(suspension.offenderId) ||
          playerIds.includes(suspension.servedById),
      );
      if (suspensions.length > 0) {
        setPendingExternalSuspensionAction({
          allowEnd: activeHalf !== null,
          label: "One of the selected starting players",
          onCancel: () => setStarting7DialogOpen(false),
          onContinue: () => {
            void handleSaveStarting7(playerIds);
          },
          suspensions,
        });
        return;
      }
      void handleSaveStarting7(playerIds);
    },
    [activeHalf, activeSuspensions, disqualifiedPlayerIds, handleSaveStarting7],
  );

  const handleEndExternalSuspensionAndContinue = useCallback(
    async (suspension: ActiveSuspension) => {
      if (
        !pendingExternalSuspensionAction ||
        endingExternalSuspensionId !== null
      ) {
        return;
      }
      setEndingExternalSuspensionId(suspension.id);
      const ended = await endSuspensionAndContinue(
        suspension,
        pendingExternalSuspensionAction.stamp,
      );
      setEndingExternalSuspensionId(null);
      if (ended) {
        const action = pendingExternalSuspensionAction.onContinue;
        setPendingExternalSuspensionAction(null);
        action();
      }
    },
    [
      endSuspensionAndContinue,
      endingExternalSuspensionId,
      pendingExternalSuspensionAction,
    ],
  );

  const undoEventById = useCallback(
    async (eventId: ClientId): Promise<boolean> => {
      if (isUndoingLastEvent || matchSync.status === "saving") {
        return false;
      }

      setIsUndoingLastEvent(true);
      beginMatchSaving();

      try {
        if (collections.playerEventsCollection.get(eventId) === undefined) {
          await refreshActiveMatchCollections(collections);
          if (collections.playerEventsCollection.get(eventId) === undefined) {
            markMatchFailed(STALE_EVENT_REMOVED_MESSAGE, null);
            return false;
          }
        }

        const tx = collections.playerEventsCollection.delete(eventId);
        await awaitPlayerEventDeletionPersistence(collections, tx, eventId);
        markMatchSaved();
        return true;
      } catch (error) {
        const conflictMessage = getStaleMatchConflictMessage(error);
        if (conflictMessage) {
          markMatchFailed(conflictMessage, null);
          return false;
        }
        console.error("Failed to undo last event", error);
        markMatchFailed(
          "Could not undo the last event. Please try again.",
          () => {
            void undoEventById(eventId);
          },
        );
        return false;
      } finally {
        setIsUndoingLastEvent(false);
      }
    },
    [
      collections,
      isUndoingLastEvent,
      matchSync.status,
      markMatchSaved,
      markMatchFailed,
      beginMatchSaving,
    ],
  );

  const handleUndoLastEvent = useCallback(() => {
    const event = getLastUndoableEvent(activeGameEvents);
    if (event == null) {
      return;
    }
    void undoEventById(event.id);
  }, [activeGameEvents, undoEventById]);

  const handleQuickUndo = useCallback(
    async (event: PlayerEvent) => {
      const summary = formatUndoEventLabel(event, getPlayerLabel);
      const removed = await undoEventById(event.id);
      if (removed) {
        setLastUndone({ event, summary });
      }
    },
    [getPlayerLabel, undoEventById],
  );

  const handleRedoLastUndone = useCallback(() => {
    if (
      !lastUndone ||
      !activeGameData ||
      activeHalf !== lastUndone.event.half
    ) {
      return;
    }
    if (!eventActor.getSnapshot().matches("idle")) {
      return;
    }
    const { event } = lastUndone;
    setLastUndone(null);
    send({
      type: "COMMIT",
      playerEvent: {
        ...event,
        id: createClientId(),
        sequence: null,
      },
    });
  }, [activeGameData, activeHalf, eventActor, lastUndone, send]);

  const handleSaveEventEdit = useCallback(
    async (eventId: ClientId, body: PatchPlayerEventBody): Promise<boolean> => {
      if (isEditingEvent || matchSync.status === "saving") {
        return false;
      }
      setIsEditingEvent(true);
      beginMatchSaving();
      try {
        await updatePlayerEventMutation(eventId, body);
        await collections.playerEventsCollection.utils.refetch();
        markMatchSaved();
        return true;
      } catch (error) {
        const conflictMessage = getStaleMatchConflictMessage(error);
        if (conflictMessage) {
          await refreshActiveMatchCollections(collections).catch(() => {});
          markMatchFailed(conflictMessage, null);
          return false;
        }
        console.error("Failed to edit event", error);
        markMatchFailed("Could not save changes. Please try again.", () => {
          void handleSaveEventEdit(eventId, body);
        });
        return false;
      } finally {
        setIsEditingEvent(false);
      }
    },
    [
      beginMatchSaving,
      collections,
      isEditingEvent,
      markMatchFailed,
      markMatchSaved,
      matchSync.status,
    ],
  );

  const handleDeleteEditedEvent = useCallback(
    async (eventId: ClientId): Promise<boolean> => {
      if (isEditingEvent || matchSync.status === "saving") {
        return false;
      }
      setIsEditingEvent(true);
      beginMatchSaving();
      try {
        if (collections.playerEventsCollection.get(eventId) === undefined) {
          await refreshActiveMatchCollections(collections);
          if (collections.playerEventsCollection.get(eventId) === undefined) {
            markMatchFailed(STALE_EVENT_REMOVED_MESSAGE, null);
            return false;
          }
        }
        const tx = collections.playerEventsCollection.delete(eventId);
        await awaitPlayerEventDeletionPersistence(collections, tx, eventId);
        markMatchSaved();
        return true;
      } catch (error) {
        const conflictMessage = getStaleMatchConflictMessage(error);
        if (conflictMessage) {
          markMatchFailed(conflictMessage, null);
          return false;
        }
        console.error("Failed to delete event", error);
        markMatchFailed("Could not delete the event. Please try again.", () => {
          void handleDeleteEditedEvent(eventId);
        });
        return false;
      } finally {
        setIsEditingEvent(false);
      }
    },
    [
      beginMatchSaving,
      collections,
      isEditingEvent,
      markMatchFailed,
      markMatchSaved,
      matchSync.status,
    ],
  );

  const editingEvent = useMemo(
    () =>
      editingEventId
        ? (activeGameEvents.find((item) => item.id === editingEventId) ?? null)
        : null,
    [activeGameEvents, editingEventId],
  );

  const endedSuspensionIds = useMemo(
    () =>
      new Set(
        activeGameEvents.flatMap((item) =>
          item.eventType === "twoMinuteSuspensionEnded"
            ? [item.event.suspensionId]
            : [],
        ),
      ),
    [activeGameEvents],
  );

  const eligibleBenchCount = useMemo(
    () =>
      selectedTeamPlayers.filter(
        (player) =>
          !activePlayerIds.has(player.id) &&
          !disqualifiedPlayerIds.has(player.id),
      ).length,
    [activePlayerIds, disqualifiedPlayerIds, selectedTeamPlayers],
  );

  const onCourtPlayersForBenchSub = useMemo(
    () =>
      selectedTeamPlayers
        .filter(
          (player) =>
            activePlayerIds.has(player.id) &&
            !disqualifiedPlayerIds.has(player.id),
        )
        .sort((a, b) => a.number - b.number),
    [activePlayerIds, disqualifiedPlayerIds, selectedTeamPlayers],
  );

  function commitReviewedEvent(draft: PlayerEventDraft, stamp: EventStamp) {
    if (
      activeGameData?.gameId !== stamp.game_id ||
      activeHalf !== stamp.half ||
      !eventActor.getSnapshot().matches("idle")
    ) {
      throw new Error("The match is no longer ready for this event.");
    }
    const playerEvent = voiceDraftToPlayerEvent(
      draft,
      stamp,
      selectedTeamPlayers,
    );
    const disqualifiedPlayerId = getDisqualifiedParticipantId(
      playerEvent,
      disqualifiedPlayerIds,
    );
    if (disqualifiedPlayerId !== null) {
      const number = selectedTeamPlayers.find(
        (player) => player.id === disqualifiedPlayerId,
      )?.number;
      throw new Error(
        number !== undefined
          ? formatDisqualifiedPlayerMessage(number)
          : "Player is disqualified with a red card",
      );
    }
    // Once accepted the machine owns the write and retries with the same ID.
    send({
      type: "COMMIT",
      playerEvent,
    });
  }

  const hasUnresolvedMutation = hasUnresolvedMatchMutation(matchSync);
  const isMutationBusy =
    hasUnresolvedMutation ||
    isPersistingEvent ||
    isSavingStarting7 ||
    isSavingQuickSub ||
    isUndoingLastEvent ||
    isEditingEvent;

  const firstHalfDurationMs = activeGameData?.clock.firstHalfDurationMs ?? null;
  const timedActiveSuspensions = getTimedActiveSuspensions(activeGameEvents, {
    matchStatus,
    currentHalfElapsedSeconds: eventElapsedSeconds,
    firstHalfDurationSeconds:
      firstHalfDurationMs === null
        ? null
        : Math.floor(firstHalfDurationMs / 1000),
  });

  const isModalOpen =
    starting7DialogOpen ||
    quickSubDialogOpen ||
    !state.matches("idle") ||
    quickPlayerAction !== null ||
    editingEvent !== null ||
    benchSubPickerOpen ||
    pendingExternalSuspensionAction !== null;

  return (
    <>
      <ActiveGameView
        key={`${activeGameData?.gameId}-${matchStatus}`}
        activeGameEvents={activeGameEvents}
        activePlayerIds={activePlayerIds}
        isModalOpen={isModalOpen}
        eventButtonsDisabled={
          !activeGame.data ||
          selectedTeamPlayers.length === 0 ||
          startingPlayerIds.length === 0 ||
          activeHalf === null ||
          isMutationBusy
        }
        activeSuspensions={activeSuspensions}
        benchAttributionPrompt={
          benchPrompt
            ? {
                playerId: benchPrompt.playerId,
                playerLabel: getPlayerLabel(benchPrompt.playerId),
              }
            : null
        }
        disqualifiedPlayerIds={disqualifiedPlayerIds}
        endSuspensionDisabled={isMutationBusy}
        getPlayerLabel={getPlayerLabel}
        game={activeGameData}
        latestEvent={lastUndoableEvent}
        matchClock={{ minutes, seconds }}
        redoDisabled={
          !lastUndone ||
          isMutationBusy ||
          activeGameData?.gameId !== lastUndone.event.game_id ||
          activeHalf !== lastUndone.event.half
        }
        timedActiveSuspensions={timedActiveSuspensions}
        undoneSummary={lastUndone?.summary ?? null}
        voiceStamp={
          activeGameData && activeHalf
            ? {
                game_id: activeGameData.gameId,
                half: activeHalf,
                ellapsed_seconds: eventElapsedSeconds,
              }
            : null
        }
        onCommitVoiceEvent={commitReviewedEvent}
        onDismissBenchPrompt={() => {
          setBenchPrompt(null);
          setBenchSubPickerOpen(false);
        }}
        onEditEvent={(event) => {
          if (!isMutationBusy) {
            setEditingEventId(event.id);
          }
        }}
        onEndSuspension={endSuspensionAndContinue}
        onOpenBenchSubPicker={() => setBenchSubPickerOpen(true)}
        onQuickGoal={handleQuickGoal}
        onQuickUndo={(event) => {
          void handleQuickUndo(event);
        }}
        onRecordEvent={handleStartEvent}
        onRedo={handleRedoLastUndone}
        onSelectOnCourtPlayer={handleSelectOnCourtPlayer}
        onSetStartingLineup={() => {
          if (activeGameData != null) {
            setStarting7DialogOpen(true);
          }
        }}
        onUndoLastEvent={handleUndoLastEvent}
        selectedTeamPlayers={selectedTeamPlayers}
        startingPlayerIds={startingPlayerIds}
        undoDisabled={
          lastUndoableEvent == null ||
          isMutationBusy ||
          (lastUndoableEvent.eventType === "shot" &&
            lastUndoableEvent.event.goal &&
            score.us === 0)
        }
        undoEventLabel={undoEventLabel}
      />
      <ActiveGameEventDialogs
        activePlayerIds={activePlayerIds}
        activeSuspensions={activeSuspensions}
        disqualifiedPlayerIds={disqualifiedPlayerIds}
        getPlayerLabel={getPlayerLabel}
        isSuspensionEndBlocked={hasUnresolvedMutation}
        isSavingQuickSub={isSavingQuickSub}
        isSavingStarting7={isSavingStarting7}
        quickSubDialogOpen={quickSubDialogOpen}
        quickSubPairs={teamQuickSubPairs}
        selectedTeamPlayers={selectedTeamPlayers}
        send={send}
        starting7DialogOpen={starting7DialogOpen}
        startingPlayerIds={startingPlayerIds}
        state={state}
        onCloseQuickSub={() => {
          if (!isSavingQuickSub) {
            setQuickSubDialogOpen(false);
          }
        }}
        onCloseStarting7={() => {
          if (!isSavingStarting7) {
            setStarting7DialogOpen(false);
          }
        }}
        onPickManually={handlePickManually}
        onEndSuspensionAndContinue={(suspension) => {
          const { game_id, half, ellapsed_seconds } = state.context.playerEvent;
          if (
            !activeGameData ||
            game_id !== activeGameData.gameId ||
            !half ||
            ellapsed_seconds === undefined
          )
            return Promise.resolve(false);
          return endSuspensionAndContinue(suspension, {
            game_id: activeGameData.gameId,
            half,
            ellapsed_seconds,
          });
        }}
        onQuickSub={handleQuickSubAttempt}
        onSaveStarting7={handleStarting7Attempt}
      />
      <PlayerQuickActionDialog
        open={quickPlayerAction !== null}
        player={quickPlayerAction?.player ?? null}
        stamp={quickPlayerAction?.stamp ?? null}
        canSubOut={eligibleBenchCount > 0}
        disabled={isMutationBusy}
        onAction={handlePlayerQuickAction}
        onClose={() => setQuickPlayerAction(null)}
      />
      <EditEventDialog
        event={editingEvent}
        players={selectedTeamPlayers}
        disqualifiedPlayerIds={disqualifiedPlayerIds}
        endedSuspensionIds={endedSuspensionIds}
        canRemoveGoal={score.us > 0}
        isSaving={isEditingEvent}
        onSave={handleSaveEventEdit}
        onDelete={handleDeleteEditedEvent}
        onClose={() => setEditingEventId(null)}
      />
      {benchPrompt && benchSubPickerOpen ? (
        <Picker
          isOpen
          onClose={() => {
            if (!isSavingQuickSub) setBenchSubPickerOpen(false);
          }}
          title={`Sub ${getPlayerLabel(benchPrompt.playerId)} in for…`}
        >
          <Grid columns={2} gap={2}>
            {onCourtPlayersForBenchSub.map((player) => (
              <Button
                key={player.id}
                tile
                variant="secondary"
                isDisabled={isMutationBusy}
                onClick={() =>
                  handleQuickSubAttempt(
                    player.id,
                    benchPrompt.playerId,
                    benchPrompt.stamp,
                  )
                }
              >
                <PlayerLabel number={player.number} name={player.name} />
              </Button>
            ))}
          </Grid>
        </Picker>
      ) : null}
      {pendingExternalSuspensionAction ? (
        <SuspensionWarningDialog
          getPlayerLabel={getPlayerLabel}
          isBlocked={hasUnresolvedMutation}
          isEnding={endingExternalSuspensionId !== null}
          onCancel={() => {
            const action = pendingExternalSuspensionAction.onCancel;
            setPendingExternalSuspensionAction(null);
            // Leave the parent picker open so the user can choose a different
            // player. Close it only when sync is blocked, because Continue/End
            // are disabled and cancel is the only way out of that dialog.
            if (hasUnresolvedMutation) {
              action();
            }
          }}
          onContinue={() => {
            const action = pendingExternalSuspensionAction.onContinue;
            setPendingExternalSuspensionAction(null);
            action();
          }}
          onEndAndContinue={
            pendingExternalSuspensionAction.allowEnd
              ? (suspension) => {
                  void handleEndExternalSuspensionAndContinue(suspension);
                }
              : undefined
          }
          open
          playerLabel={pendingExternalSuspensionAction.label}
          suspensions={pendingExternalSuspensionAction.suspensions}
        />
      ) : null}
    </>
  );
}

export default ActiveGame;

export { getActivePlayers } from "@/components/active-game/utils/activePlayers";
