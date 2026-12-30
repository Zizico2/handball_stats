"use client";

import { LayoutContent } from "@astryxdesign/core/Layout";
import * as stylex from "@stylexjs/stylex";
import { useMatch, useMatchSync } from "@/components/MatchProvider";

const styles = stylex.create({
  score: { whiteSpace: "nowrap" },
  columns: {
    display: "grid",
    height: "100%",
    gap: 16,
    gridTemplateColumns: "repeat(2,minmax(0,1fr))",
    gridTemplateRows: "minmax(0,1fr)",
  },
});

import { Layout } from "@astryxdesign/core/Layout";
import { Stack } from "@astryxdesign/core/Stack";

import { EventGroupButtons } from "@/components/active-game/EventGroupButtons";
import { MatchClock } from "@/components/active-game/MatchClock";
import {
  ActiveSuspensionsStrip,
  OnCourtChips,
  StartingLineupPrompt,
} from "@/components/active-game/OnCourtChips";
import type {
  ActiveSuspension,
  TimedActiveSuspension,
} from "@/components/active-game/utils/activeSuspensions";
import { VoiceInput } from "@/components/active-game/VoiceInput";
import { EventLog } from "@/components/event-log/EventLog";
import { MatchSyncFailureCallout } from "@/components/MatchSyncFailureCallout";
import {
  Action as Button,
  Footer,
  Page,
  useDesktop,
} from "@/components/ui/Court";
import type {
  EventGroup,
  EventStamp,
  PlayerEvent,
  PlayerEventDraft,
  TeamPlayer,
} from "@/datamodel";
import type {
  ActiveGameControlsState,
  PrimaryClockAction,
} from "@/lib/matchControls";

import { useVoiceInput } from "./hooks/useVoiceInput";

interface ActiveGameViewProps {
  activeGameEvents: PlayerEvent[];
  activePlayerNumbers: Set<number>;
  activeSuspensions: ActiveSuspension[];
  endSuspensionDisabled: boolean;
  eventButtonsDisabled: boolean;
  getPlayerLabel: (number: number) => string;
  hasActiveGame: boolean;
  matchClock: { minutes: number; seconds: number };
  timedActiveSuspensions: TimedActiveSuspension[];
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
  endSuspensionDisabled,
  eventButtonsDisabled,
  getPlayerLabel,
  hasActiveGame,
  matchClock,
  timedActiveSuspensions,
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
  const inGameControls = useMatch().controls;
  const matchSync = useMatchSync();
  const hasUnresolvedMutation =
    matchSync.status === "saving" || matchSync.status === "failed";

  const desktop = useDesktop();
  if (!hasActiveGame)
    return (
      <Page title="Active Game">
        <p>No active game. Choose a home team first.</p>
        <Button href="/new-game">Go to New Game</Button>
      </Page>
    );
  const header = (
    <Stack gap={2} padding={4}>
      <Stack direction="horizontal" justify="between" align="center">
        <h2>{inGameControls.teamName}</h2>
        <strong {...stylex.props(styles.score)}>
          {inGameControls.goals} {inGameControls.goals === 1 ? "goal" : "goals"}
        </strong>
      </Stack>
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
    </Stack>
  );
  const players = (
    <Stack padding={4} gap={3}>
      {startingPlayerNumbers.length === 0 ? (
        <StartingLineupPrompt onSetStartingLineup={onSetStartingLineup} />
      ) : (
        <OnCourtChips
          activePlayerNumbers={activePlayerNumbers}
          selectedTeamPlayers={selectedTeamPlayers}
        />
      )}
      <ActiveSuspensionsStrip
        suspensions={timedActiveSuspensions}
        getPlayerLabel={getPlayerLabel}
        canEnd={voiceStamp !== null}
        endDisabled={endSuspensionDisabled || voice.busy}
        onEndSuspension={(suspension) =>
          voiceStamp
            ? onEndSuspension(suspension, voiceStamp)
            : Promise.resolve(false)
        }
      />
    </Stack>
  );
  const actions = (
    <Footer>
      <EventGroupButtons
        disabled={eventButtonsDisabled || voice.busy}
        onRecordEvent={onRecordEvent}
      />
      <VoiceInput {...voice} getPlayerLabel={getPlayerLabel} />
    </Footer>
  );
  const log = (
    <Stack padding={4}>
      <EventLog
        events={activeGameEvents}
        getPlayerLabel={getPlayerLabel}
        undoDisabled={undoDisabled || voice.busy}
        undoEventLabel={undoEventLabel}
        onUndoLastEvent={onUndoLastEvent}
      />
    </Stack>
  );
  return desktop ? (
    <section {...stylex.props(styles.columns)}>
      <Layout height="fill" header={header} footer={actions}>
        <LayoutContent padding={0} label="Players">
          {players}
        </LayoutContent>
      </Layout>
      <Layout height="fill">
        <LayoutContent padding={0} role="region" label="Match events">
          {log}
        </LayoutContent>
      </Layout>
    </section>
  ) : (
    <Layout height="fill" header={header} footer={actions}>
      <LayoutContent padding={0} role="region" label="Match events">
        {players}
        {log}
      </LayoutContent>
    </Layout>
  );
}
