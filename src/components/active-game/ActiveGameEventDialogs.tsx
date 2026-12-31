"use client";

import { useEffect, useState } from "react";
import type { ActorRefFrom, SnapshotFrom } from "xstate";
import { PickEventTypeDialog } from "@/components/active-game/dialogs/PickEventTypeDialog";
import { PickGoalOrNoGoalDialog } from "@/components/active-game/dialogs/PickGoalOrNoGoalDialog";
import { PickPlayerDialog } from "@/components/active-game/dialogs/PickPlayerDialog";
import { PickShotDirectionDialog } from "@/components/active-game/dialogs/PickShotDirectionDialog";
import { PickShotPositionDialog } from "@/components/active-game/dialogs/PickShotPositionDialog";
import { PickStarting7Dialog } from "@/components/active-game/dialogs/PickStarting7Dialog";
import { PickSuspensionServerDialog } from "@/components/active-game/dialogs/PickSuspensionServerDialog";
import { PickSuspensionToEndDialog } from "@/components/active-game/dialogs/PickSuspensionToEndDialog";
import { QuickSubDialog } from "@/components/active-game/dialogs/QuickSubDialog";
import { SuspensionWarningDialog } from "@/components/active-game/dialogs/SuspensionWarningDialog";
import {
  type ActiveSuspension,
  suspensionsForPlayer,
} from "@/components/active-game/utils/activeSuspensions";
import { Picker } from "@/components/ui/Court";
import { EventStep } from "@/components/ui/FullscreenModal";
import type {
  ClientId,
  EventGroup,
  QuickSubPair,
  TeamPlayer,
} from "@/datamodel";
import {
  canGoBackInEventFlow,
  type Event,
  type eventMachine,
} from "@/event_form_fsm";
import { eventLabels } from "@/lib/display/eventLabels";

type EventMachineSnapshot = SnapshotFrom<typeof eventMachine>;
type EventMachineSend = ActorRefFrom<typeof eventMachine>["send"];

interface ActiveGameEventDialogsProps {
  activePlayerIds: Set<ClientId>;
  activeSuspensions: ActiveSuspension[];
  disqualifiedPlayerIds: ReadonlySet<ClientId>;
  getPlayerLabel: (playerId: ClientId) => string;
  isSuspensionEndBlocked: boolean;
  isSavingQuickSub: boolean;
  isSavingStarting7: boolean;
  onCloseQuickSub: () => void;
  onCloseStarting7: () => void;
  onEndSuspensionAndContinue: (
    suspension: ActiveSuspension,
  ) => Promise<boolean>;
  onPickManually: () => void;
  onQuickSub: (playerOutId: ClientId, playerInId: ClientId) => void;
  onSaveStarting7: (playerIds: ClientId[]) => void;
  quickSubDialogOpen: boolean;
  quickSubPairs: QuickSubPair[];
  selectedTeamPlayers: TeamPlayer[];
  send: EventMachineSend;
  starting7DialogOpen: boolean;
  startingPlayerIds: ClientId[];
  state: EventMachineSnapshot;
}

interface PendingPlayerSelection {
  playerId: ClientId;
  suspensions: ActiveSuspension[];
}

export function ActiveGameEventDialogs({
  activePlayerIds,
  activeSuspensions,
  disqualifiedPlayerIds,
  getPlayerLabel,
  isSuspensionEndBlocked,
  isSavingQuickSub,
  isSavingStarting7,
  onCloseQuickSub,
  onCloseStarting7,
  onEndSuspensionAndContinue,
  onPickManually,
  onQuickSub,
  onSaveStarting7,
  quickSubDialogOpen,
  quickSubPairs,
  selectedTeamPlayers,
  send,
  starting7DialogOpen,
  startingPlayerIds,
  state,
}: ActiveGameEventDialogsProps) {
  const [pendingPlayerSelection, setPendingPlayerSelection] =
    useState<PendingPlayerSelection | null>(null);
  const [endingSuspensionId, setEndingSuspensionId] = useState<string | null>(
    null,
  );
  const dialogsLocked =
    state.matches("finished") || state.matches("persistFailed");

  useEffect(() => {
    if (
      !state.matches("pickingPlayer") &&
      !state.matches("pickingSubstitutionPlayerIn")
    ) {
      setPendingPlayerSelection(null);
    }
  }, [state]);

  useEffect(() => {
    if (!pendingPlayerSelection) {
      return;
    }
    const stillActive = pendingPlayerSelection.suspensions.some((pending) =>
      activeSuspensions.some((current) => current.id === pending.id),
    );
    if (!stillActive) {
      setPendingPlayerSelection(null);
    }
  }, [activeSuspensions, pendingPlayerSelection]);

  const cancel = () => send({ type: "CANCEL" });

  const handlePickPlayer = (
    pickedPlayerId: ClientId | null,
    shouldWarn: boolean,
  ) => {
    if (dialogsLocked) {
      return;
    }
    if (pickedPlayerId === null) {
      cancel();
      return;
    }
    if (disqualifiedPlayerIds.has(pickedPlayerId)) {
      return;
    }

    const suspensions = suspensionsForPlayer(activeSuspensions, pickedPlayerId);
    if (shouldWarn && suspensions.length > 0) {
      setPendingPlayerSelection({ playerId: pickedPlayerId, suspensions });
      return;
    }
    send({ type: "PICK_PLAYER", playerId: pickedPlayerId });
  };

  const continuePendingPlayerSelection = () => {
    if (!pendingPlayerSelection) {
      return;
    }
    const playerId = pendingPlayerSelection.playerId;
    setPendingPlayerSelection(null);
    send({ type: "PICK_PLAYER", playerId });
  };

  const endSuspensionAndContinue = async (suspension: ActiveSuspension) => {
    if (!pendingPlayerSelection || endingSuspensionId !== null) {
      return;
    }
    setEndingSuspensionId(suspension.id);
    const ended = await onEndSuspensionAndContinue(suspension);
    setEndingSuspensionId(null);
    if (ended) {
      continuePendingPlayerSelection();
    }
  };

  const suspensionOffenderId = state.context.playerEvent.playerId;
  const isPickingSubstitutionEntry = state.matches(
    "pickingSubstitutionPlayerIn",
  );
  const isPickingSubstitutionExit =
    state.matches("pickingPlayer") &&
    state.context.playerEvent.eventType === "substitution";

  const draft = state.context.playerEvent;
  const summaryDetails: string[] = [];
  if (draft.eventType === "shot" && draft.event) {
    for (const value of Object.values(draft.event)) {
      if (value === undefined || value === null) continue;
      summaryDetails.push(
        typeof value === "boolean"
          ? value
            ? "Goal"
            : "No goal"
          : String(value).replace(/([a-z])([A-Z])/g, "$1 $2"),
      );
    }
  } else if (draft.eventType === "substitution" && draft.event?.playerInId) {
    summaryDetails.push(getPlayerLabel(draft.event.playerInId));
  } else if (
    draft.eventType === "twoMinuteSuspension" &&
    draft.event?.servedById
  ) {
    summaryDetails.push(getPlayerLabel(draft.event.servedById));
  }

  const summary = [
    state.context.quickGoal
      ? "Goal"
      : draft.eventType
        ? draft.eventType === "startingPlayer"
          ? "Starting lineup"
          : eventLabels[draft.eventType]
        : draft.eventGroup,
    draft.playerId != null ? getPlayerLabel(draft.playerId) : null,
    ...summaryDetails,
  ]
    .filter(Boolean)
    .join(" · ");
  const showBack = canGoBackInEventFlow(state);
  return (
    <>
      {starting7DialogOpen ? (
        <PickStarting7Dialog
          activePlayerIds={activePlayerIds}
          activeSuspensions={activeSuspensions}
          currentStartingIds={startingPlayerIds}
          disqualifiedPlayerIds={disqualifiedPlayerIds}
          isSaving={isSavingStarting7}
          open={starting7DialogOpen}
          players={selectedTeamPlayers}
          onClose={onCloseStarting7}
          onSave={onSaveStarting7}
        />
      ) : null}
      {quickSubDialogOpen ? (
        <QuickSubDialog
          activePlayerIds={activePlayerIds}
          activeSuspensions={activeSuspensions}
          disqualifiedPlayerIds={disqualifiedPlayerIds}
          isSaving={isSavingQuickSub}
          open={quickSubDialogOpen}
          pairs={quickSubPairs}
          players={selectedTeamPlayers}
          onClose={onCloseQuickSub}
          onPickManually={onPickManually}
          onQuickSub={onQuickSub}
        />
      ) : null}
      <Picker
        title={state.context.quickGoal ? "Quick goal" : "Record event"}
        isOpen={
          !dialogsLocked && !state.matches("idle") && !pendingPlayerSelection
        }
        onBack={showBack ? () => send({ type: "BACK" }) : undefined}
        onClose={cancel}
      >
        <EventStep value={true}>
          {summary && <p>{summary}</p>}
          <PickPlayerDialog
            activePlayerIds={activePlayerIds}
            activeSuspensions={activeSuspensions}
            disqualifiedPlayerIds={disqualifiedPlayerIds}
            open={
              state.matches("pickingPlayer") && pendingPlayerSelection === null
            }
            players={selectedTeamPlayers}
            prioritizeActive
            selectionMode={isPickingSubstitutionExit ? "onCourtOnly" : "all"}
            title={
              isPickingSubstitutionExit
                ? "Pick Player Leaving"
                : state.context.quickGoal
                  ? "Who scored?"
                  : "Pick a Player"
            }
            onPickPlayer={(pickedPlayerId) =>
              handlePickPlayer(pickedPlayerId, !isPickingSubstitutionExit)
            }
          />
          <PickPlayerDialog
            activePlayerIds={activePlayerIds}
            activeSuspensions={activeSuspensions}
            disqualifiedPlayerIds={disqualifiedPlayerIds}
            open={
              state.matches("pickingSubstitutionPlayerIn") &&
              pendingPlayerSelection === null
            }
            players={selectedTeamPlayers}
            prioritizeActive={false}
            selectionMode="benchOnly"
            title="Pick Player Entering"
            onPickPlayer={(pickedPlayerId) =>
              handlePickPlayer(pickedPlayerId, isPickingSubstitutionEntry)
            }
          />
          {state.matches("pickingSuspensionServer") &&
          suspensionOffenderId != null ? (
            <PickSuspensionServerDialog
              activePlayerIds={activePlayerIds}
              activeSuspensions={activeSuspensions}
              disqualifiedPlayerIds={disqualifiedPlayerIds}
              offenderId={suspensionOffenderId}
              open
              players={selectedTeamPlayers}
              onPickServer={(pickedPlayerId) => {
                if (pickedPlayerId === null) {
                  cancel();
                } else {
                  send({
                    type: "PICK_SUSPENSION_SERVER",
                    playerId: pickedPlayerId,
                  });
                }
              }}
            />
          ) : null}
          <PickSuspensionToEndDialog
            activeSuspensions={activeSuspensions}
            getPlayerLabel={getPlayerLabel}
            open={state.matches("pickingSuspensionToEnd")}
            onPick={(selection) => {
              if (selection === null) {
                cancel();
              } else {
                send({
                  type: "PICK_SUSPENSION_TO_END",
                  playerId: selection.playerId,
                  suspensionId: selection.suspensionId,
                });
              }
            }}
          />
          <PickShotDirectionDialog
            open={state.matches("pickingShotDirection")}
            onPick={(pick) => {
              if (dialogsLocked) {
                return;
              }
              if (pick) {
                send({ type: "PICK_SHOT_DIRECTION", pick });
              } else {
                cancel();
              }
            }}
          />
          <PickGoalOrNoGoalDialog
            open={state.matches("pickingGoalOrNoGoal")}
            onPickGoalOrNoGoal={(goal) => {
              if (dialogsLocked) {
                return;
              }
              if (goal !== null) {
                send({ type: "PICK_GOAL_OR_NO_GOAL", goal });
              } else {
                cancel();
              }
            }}
          />
          <PickShotPositionDialog
            open={state.matches("pickingShotPosition")}
            onPickShotPosition={(position) => {
              if (dialogsLocked) {
                return;
              }
              if (position) {
                send({ type: "PICK_SHOT_POSITION", position });
              } else {
                cancel();
              }
            }}
            onSkip={() => {
              if (!dialogsLocked) {
                send({ type: "PICK_SHOT_POSITION", position: null });
              }
            }}
          />
          <PickEventTypeDialog
            group="attack"
            open={state.matches("startingAttack")}
            onPickEventType={(eventType) => {
              if (dialogsLocked) {
                return;
              }
              if (eventType) {
                send({ type: "PICK_ATTACK_EVENT_TYPE", eventType });
              } else {
                cancel();
              }
            }}
          />
          <PickEventTypeDialog
            group="defense"
            open={state.matches("startingDefense")}
            onPickEventType={(eventType) => {
              if (dialogsLocked) {
                return;
              }
              if (eventType) {
                send({ type: "PICK_DEFENSE_EVENT_TYPE", eventType });
              } else {
                cancel();
              }
            }}
          />
          <PickEventTypeDialog
            disabledEventTypes={
              activeSuspensions.length > 0
                ? new Set()
                : new Set(["twoMinuteSuspensionEnded"])
            }
            group="sanction"
            open={state.matches("startingSanction")}
            onPickEventType={(eventType) => {
              if (dialogsLocked) {
                return;
              }
              if (eventType) {
                send({ type: "PICK_SANCTION_EVENT_TYPE", eventType });
              } else {
                cancel();
              }
            }}
          />
        </EventStep>
      </Picker>
      {pendingPlayerSelection ? (
        <SuspensionWarningDialog
          getPlayerLabel={getPlayerLabel}
          isBlocked={isSuspensionEndBlocked}
          isEnding={endingSuspensionId !== null}
          onCancel={() => {
            setPendingPlayerSelection(null);
            if (isSuspensionEndBlocked) {
              send({ type: "CANCEL" });
            }
          }}
          onContinue={continuePendingPlayerSelection}
          onEndAndContinue={(suspension) => {
            void endSuspensionAndContinue(suspension);
          }}
          open
          playerLabel={getPlayerLabel(pendingPlayerSelection.playerId)}
          suspensions={pendingPlayerSelection.suspensions}
        />
      ) : null}
    </>
  );
}

export type { Event, EventGroup };
