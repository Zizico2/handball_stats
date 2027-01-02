"use client";

import {
  Layout,
  LayoutContent,
  LayoutFooter,
  LayoutHeader,
} from "@astryxdesign/core/Layout";
import { Stack } from "@astryxdesign/core/Stack";
import {
  borderVars,
  colorVars,
  radiusVars,
  shadowVars,
} from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { EventGroupButtons } from "@/components/active-game/EventGroupButtons";
import { LatestPlayBar } from "@/components/active-game/LatestPlayBar";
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
import { UndoLastEventControl } from "@/components/event-log/UndoLastEventControl";
import { useMatch, useMatchSync } from "@/components/MatchProvider";
import { MatchSyncFailureCallout } from "@/components/MatchSyncFailureCallout";
import { AlertCallout, AlertCalloutButton } from "@/components/ui/AlertCallout";
import {
  Action as Button,
  Footer,
  Page,
  useDesktop,
} from "@/components/ui/Court";
import type {
  ActiveGame,
  ClientId,
  EventGroup,
  EventStamp,
  GameEvent,
  GameLineup,
  PlayerEvent,
  PlayerEventDraft,
  TeamPlayer,
} from "@/datamodel";
import type {
  ActiveGameControlsState,
  PrimaryClockAction,
} from "@/lib/matchControls";
import { hasUnresolvedMatchMutation } from "@/matchSync";
import { useVoiceInput } from "./hooks/useVoiceInput";
import { Scoreboard } from "./Scoreboard";

const styles = stylex.create({
  columns: {
    display: "grid",
    height: "100%",
    gridTemplateColumns: "repeat(2,minmax(0,1fr))",
    gridTemplateRows: "minmax(0,1fr)",
    backgroundColor: colorVars["--color-background-body"],
  },
  recessedLayout: {
    backgroundColor: colorVars["--color-background-body"],
  },
  rightColumn: {
    borderLeftWidth: borderVars["--border-width"],
    borderLeftStyle: "solid",
    borderLeftColor: colorVars["--color-border"],
  },
  desktopSurface: {
    backgroundColor: colorVars["--color-background-surface"],
  },
  mobileHeader: {
    position: "relative",
    zIndex: 1,
    backgroundColor: colorVars["--color-background-surface"],
    borderBottomWidth: borderVars["--border-width"],
    borderBottomStyle: "solid",
    borderBottomColor: colorVars["--color-border"],
    borderBottomLeftRadius: radiusVars["--radius-container"],
    borderBottomRightRadius: radiusVars["--radius-container"],
    boxShadow: shadowVars["--shadow-low"],
  },
  mobileFooter: {
    position: "relative",
    zIndex: 1,
    backgroundColor: colorVars["--color-background-surface"],
    borderTopWidth: borderVars["--border-width"],
    borderTopStyle: "solid",
    borderTopColor: colorVars["--color-border"],
    borderTopLeftRadius: radiusVars["--radius-container"],
    borderTopRightRadius: radiusVars["--radius-container"],
    boxShadow: shadowVars["--shadow-med"],
  },
});

interface ActiveGameViewProps {
  activeGameEvents: GameEvent[];
  activeGameLineups: GameLineup[];
  activePlayerIds: Set<ClientId>;
  activeSuspensions: ActiveSuspension[];
  benchAttributionPrompt: {
    playerId: ClientId;
    playerLabel: string;
  } | null;
  disqualifiedPlayerIds: ReadonlySet<ClientId>;
  endSuspensionDisabled: boolean;
  eventButtonsDisabled: boolean;
  getPlayerLabel: (playerId: ClientId) => string;
  game: ActiveGame | null;
  isModalOpen?: boolean;
  latestEvent: PlayerEvent | null;
  matchClock: { minutes: number; seconds: number };
  redoDisabled: boolean;
  timedActiveSuspensions: TimedActiveSuspension[];
  undoneSummary: string | null;
  onCommitVoiceEvent: (draft: PlayerEventDraft, stamp: EventStamp) => void;
  onDismissBenchPrompt: () => void;
  onEditEvent: (event: PlayerEvent) => void;
  onEndSuspension: (
    suspension: ActiveSuspension,
    stamp: EventStamp,
  ) => Promise<boolean>;
  onOpenBenchSubPicker: () => void;
  onQuickGoal: () => void;
  onQuickUndo: (event: PlayerEvent) => void;
  onRedo: () => void;
  onSelectOnCourtPlayer: (player: TeamPlayer) => void;
  voiceStamp: EventStamp | null;
  onRecordEvent: (group: EventGroup) => void;
  onSetStartingLineup: () => void;
  onUndoLastEvent: () => void;

  selectedTeamPlayers: TeamPlayer[];
  startingPlayerIds: ClientId[];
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
      void controls.onStartHalftime();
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
  activeGameLineups,
  activePlayerIds,
  activeSuspensions,
  benchAttributionPrompt,
  disqualifiedPlayerIds,
  endSuspensionDisabled,
  eventButtonsDisabled,
  getPlayerLabel,
  game,
  isModalOpen = false,
  latestEvent,
  matchClock,
  redoDisabled,
  timedActiveSuspensions,
  undoneSummary,
  onCommitVoiceEvent,
  onDismissBenchPrompt,
  onEditEvent,
  onOpenBenchSubPicker,
  onQuickGoal,
  onQuickUndo,
  onRecordEvent,
  onRedo,
  onSelectOnCourtPlayer,
  onSetStartingLineup,
  onUndoLastEvent,
  onEndSuspension,
  selectedTeamPlayers,
  startingPlayerIds,
  undoDisabled,
  undoEventLabel,
  voiceStamp,
}: ActiveGameViewProps) {
  const voice = useVoiceInput({
    players: selectedTeamPlayers,
    activePlayerIds,
    activeSuspensions,
    disqualifiedPlayerIds,
    stamp: voiceStamp,
    disabled: eventButtonsDisabled,
    onCommit: onCommitVoiceEvent,
    onEndSuspension,
  });
  const inGameControls = useMatch().controls;
  const matchSync = useMatchSync();
  const hasUnresolvedMutation = hasUnresolvedMatchMutation(matchSync);

  const desktop = useDesktop();
  if (!game)
    return (
      <Page title="Active Game">
        <p>No active game. Choose a home team first.</p>
        <Button href="/new-game">Go to New Game</Button>
      </Page>
    );

  const latestPlayStrip = (
    <LatestPlayBar
      latestEvent={latestEvent}
      undoneSummary={undoneSummary}
      getPlayerLabel={getPlayerLabel}
      editDisabled={endSuspensionDisabled || voice.busy}
      undoDisabled={undoDisabled || voice.busy}
      redoDisabled={redoDisabled || voice.busy}
      onEditEvent={onEditEvent}
      onQuickUndo={onQuickUndo}
      onRedo={onRedo}
    />
  );

  const headerContent = (
    <Stack gap={2}>
      <Scoreboard
        game={game}
        name={inGameControls.teamName ?? "Us"}
        events={activeGameEvents}
        disabled={endSuspensionDisabled || voice.busy}
        reductions={timedActiveSuspensions.length}
        renderClock={(opponentGoal) => (
          <MatchClock
            hasActiveGame
            duration={game.halfDurationMinutes}
            secondaryAction={opponentGoal}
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
            halftimePending={inGameControls.isClockMutationPending}
            showReturnToFirstHalfAction={
              inGameControls.matchStatus === "halftime"
            }
            returnToFirstHalfDisabled={
              inGameControls.isClockMutationPending || hasUnresolvedMutation
            }
            onPrimaryAction={() => {
              runPrimaryClockAction(
                inGameControls.primaryClockAction,
                inGameControls,
              );
            }}
            onStartHalftime={inGameControls.onStartHalftime}
            onReturnToFirstHalf={inGameControls.onReturnToFirstHalf}
          />
        )}
      />
      <MatchSyncFailureCallout />
    </Stack>
  );

  const players = (
    <Stack padding={4} gap={3}>
      {startingPlayerIds.length === 0 ? (
        <StartingLineupPrompt onSetStartingLineup={onSetStartingLineup} />
      ) : (
        <OnCourtChips
          activePlayerIds={activePlayerIds}
          disqualifiedPlayerIds={disqualifiedPlayerIds}
          selectedTeamPlayers={selectedTeamPlayers}
          disabled={eventButtonsDisabled || voice.busy}
          inert={isModalOpen}
          grid={desktop}
          onSelectPlayer={onSelectOnCourtPlayer}
        />
      )}
      {benchAttributionPrompt ? (
        <AlertCallout
          variant="warning"
          action={
            <Stack direction="horizontal" gap={2}>
              <AlertCalloutButton onPress={onOpenBenchSubPicker}>
                Sub in for…
              </AlertCalloutButton>
              <Button size="sm" variant="ghost" onClick={onDismissBenchPrompt}>
                Dismiss
              </Button>
            </Stack>
          }
        >
          {`${benchAttributionPrompt.playerLabel} is on the bench.`}
        </AlertCallout>
      ) : null}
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

  const desktopHeader = (
    <LayoutHeader padding={4} hasDivider xstyle={styles.desktopSurface}>
      {headerContent}
    </LayoutHeader>
  );

  const mobileHeader = (
    <LayoutHeader padding={4} xstyle={styles.mobileHeader}>
      {headerContent}
    </LayoutHeader>
  );

  const desktopActions = (
    <LayoutFooter padding={0} hasDivider xstyle={styles.desktopSurface}>
      <Footer>
        <EventGroupButtons
          disabled={eventButtonsDisabled || voice.busy}
          onQuickGoal={onQuickGoal}
          onRecordEvent={onRecordEvent}
        />
        <VoiceInput {...voice} getPlayerLabel={getPlayerLabel} />
      </Footer>
    </LayoutFooter>
  );

  const mobileActions = (
    <LayoutFooter padding={0} xstyle={styles.mobileFooter}>
      <Footer>
        {latestPlayStrip}
        <EventGroupButtons
          disabled={eventButtonsDisabled || voice.busy}
          onQuickGoal={onQuickGoal}
          onRecordEvent={onRecordEvent}
        />
        <VoiceInput {...voice} getPlayerLabel={getPlayerLabel} />
      </Footer>
    </LayoutFooter>
  );

  const desktopLogHeader = (
    <LayoutHeader padding={4} hasDivider xstyle={styles.desktopSurface}>
      <Stack gap={2}>
        <UndoLastEventControl
          disabled={undoDisabled || voice.busy}
          eventLabel={undoEventLabel}
          onConfirmUndo={onUndoLastEvent}
        />
        {latestPlayStrip}
      </Stack>
    </LayoutHeader>
  );

  const log = (
    <Stack padding={4}>
      <EventLog
        hideHeader={desktop}
        events={activeGameEvents}
        lineups={activeGameLineups}
        getPlayerLabel={getPlayerLabel}
        undoDisabled={undoDisabled || voice.busy}
        undoEventLabel={undoEventLabel}
        onUndoLastEvent={onUndoLastEvent}
        editDisabled={endSuspensionDisabled || voice.busy}
        onEditEvent={onEditEvent}
      />
    </Stack>
  );

  return desktop ? (
    <section {...stylex.props(styles.columns)}>
      <Layout
        height="fill"
        xstyle={styles.recessedLayout}
        header={desktopHeader}
        footer={desktopActions}
      >
        <LayoutContent padding={0} label="Players">
          {players}
        </LayoutContent>
      </Layout>
      <Layout
        height="fill"
        xstyle={[styles.recessedLayout, styles.rightColumn]}
        header={desktopLogHeader}
      >
        <LayoutContent padding={0} role="region" label="Match events">
          {log}
        </LayoutContent>
      </Layout>
    </section>
  ) : (
    <Layout
      height="fill"
      xstyle={styles.recessedLayout}
      header={mobileHeader}
      footer={mobileActions}
    >
      <LayoutContent padding={0} role="region" label="Match events">
        {players}
        {log}
      </LayoutContent>
    </Layout>
  );
}
