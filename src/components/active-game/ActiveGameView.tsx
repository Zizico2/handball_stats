"use client";

import { Typography } from "@heroui/react";
import { useAtomValue } from "jotai";
import { AppNextLink } from "@/components/AppNextLink";
import { EventGroupButtons } from "@/components/active-game/EventGroupButtons";
import { MatchClock } from "@/components/active-game/MatchClock";
import {
  OnCourtChips,
  StartingLineupPrompt,
} from "@/components/active-game/OnCourtChips";
import type { ActiveSuspension } from "@/components/active-game/utils/activeSuspensions";
import { VoiceInput } from "@/components/active-game/VoiceInput";
import { EventLog } from "@/components/event-log/EventLog";
import { MatchSyncFailureCallout } from "@/components/MatchSyncFailureCallout";
import type {
  EventGroup,
  EventStamp,
  PlayerEvent,
  PlayerEventDraft,
  TeamPlayer,
} from "@/datamodel";
import {
  type ActiveGameControlsState,
  inGameControlsAtom,
  type PrimaryClockAction,
} from "@/inGameControlsAtoms";
import { matchSyncAtom } from "@/matchSyncAtom";
import { useVoiceInput } from "./hooks/useVoiceInput";

interface ActiveGameViewProps {
  activeGameEvents: PlayerEvent[];
  activePlayerNumbers: Set<number>;
  activeSuspensions: ActiveSuspension[];
  eventButtonsDisabled: boolean;
  getPlayerLabel: (number: number) => string;
  hasActiveGame: boolean;
  matchClock: { minutes: number; seconds: number };
  onCommitVoiceEvent: (draft: PlayerEventDraft, stamp: EventStamp) => void;
  onEndSuspension: (
    suspension: ActiveSuspension,
    stamp: EventStamp,
  ) => Promise<boolean>;
  voiceStamp: EventStamp | null;
  onRecordEvent: (group: EventGroup) => void;
  onSetStartingLineup: () => void;
  onUndoLastEvent: () => void;

  selectedTeamPlayers: TeamPlayer[];
  startingPlayerNumbers: number[];
  undoDisabled: boolean;
  undoEventLabel: string | null;
}

function runPrimaryClockAction(
  action: PrimaryClockAction,
  controls: ActiveGameControlsState,
) {
  switch (action) {
    case "start-first-half":
      controls.onStartFirstHalf();
      break;
    case "start-halftime":
      controls.onStartHalftime();
      break;
    case "start-second-half":
      controls.onStartSecondHalf();
      break;
    case "toggle-pause":
      controls.onTogglePause();
      break;
  }
}

export function ActiveGameView({
  activeGameEvents,
  activePlayerNumbers,
  activeSuspensions,
  eventButtonsDisabled,
  getPlayerLabel,
  hasActiveGame,
  matchClock,
  onCommitVoiceEvent,
  onRecordEvent,
  onSetStartingLineup,
  onUndoLastEvent,
  onEndSuspension,
  selectedTeamPlayers,
  startingPlayerNumbers,
  undoDisabled,
  undoEventLabel,
  voiceStamp,
}: ActiveGameViewProps) {
  const voice = useVoiceInput({
    players: selectedTeamPlayers,
    activePlayerNumbers,
    activeSuspensions,
    stamp: voiceStamp,
    disabled: eventButtonsDisabled,
    onCommit: onCommitVoiceEvent,
    onEndSuspension,
  });
  const inGameControls = useAtomValue(inGameControlsAtom);
  const matchSync = useAtomValue(matchSyncAtom);
  const hasUnresolvedMutation =
    matchSync.status === "saving" || matchSync.status === "failed";

  return (
    <div className="h-full w-full px-4 py-4 sm:px-6">
      <div className="mx-auto flex w-full max-w-[600px] flex-col gap-4">
        <MatchClock
          hasActiveGame={hasActiveGame}
          isRunning={inGameControls.isRunning}
          matchStatus={inGameControls.matchStatus}
          minutes={matchClock.minutes}
          seconds={matchClock.seconds}
          primaryActionDisabled={
            inGameControls.primaryClockActionDisabled || hasUnresolvedMutation
          }
          primaryActionLabel={inGameControls.primaryClockActionLabel}
          showHalftimeAction={inGameControls.matchStatus === "firstHalf"}
          halftimeDisabled={
            inGameControls.isClockMutationPending || hasUnresolvedMutation
          }
          onPrimaryAction={() => {
            runPrimaryClockAction(
              inGameControls.primaryClockAction,
              inGameControls,
            );
          }}
          onStartHalftime={inGameControls.onStartHalftime}
        />
        <MatchSyncFailureCallout />
        {!hasActiveGame ? (
          <div className="flex flex-col gap-2">
            <Typography.Paragraph color="muted">
              No active game. Choose a home team first.
            </Typography.Paragraph>
            <AppNextLink className="link" href="/new-game">
              Go to New Game
            </AppNextLink>
          </div>
        ) : startingPlayerNumbers.length === 0 ? (
          <StartingLineupPrompt onSetStartingLineup={onSetStartingLineup} />
        ) : (
          <OnCourtChips
            activePlayerNumbers={activePlayerNumbers}
            selectedTeamPlayers={selectedTeamPlayers}
          />
        )}
        <VoiceInput {...voice} getPlayerLabel={getPlayerLabel} />
        <EventGroupButtons
          disabled={eventButtonsDisabled || voice.busy}
          onRecordEvent={onRecordEvent}
        />
        <EventLog
          events={activeGameEvents}
          getPlayerLabel={getPlayerLabel}
          undoDisabled={undoDisabled || voice.busy}
          undoEventLabel={undoEventLabel}
          onUndoLastEvent={onUndoLastEvent}
        />
      </div>
    </div>
  );
}
