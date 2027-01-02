import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Stack, StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import {
  borderVars,
  colorVars,
  radiusVars,
  spacingVars,
} from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bolt,
  Check,
  CircleDot,
  RotateCcw,
  Shield,
  Timer,
  TriangleAlert,
} from "lucide-react";
import { MatchSyncFailureCallout } from "@/components/MatchSyncFailureCallout";
import { Action as Button } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";
import {
  type ClientId,
  type EventGroup,
  eventGroupFor,
  type PlayerEventDraft,
  type Shot,
  type ShotAim,
  shotAimSchema,
} from "@/datamodel";
import { eventLabels } from "@/lib/display/eventLabels";
import {
  EVENT_GROUP_LABELS,
  formatShotOutcome,
  resolveVoicePlayer,
  SHOT_AIM_LABELS,
  SHOT_SITUATION_LABELS,
  SHOT_ZONE_LABELS,
} from "@/voice/describeVoiceEvent";
import type { VoiceReview } from "../hooks/useVoiceInput";
import { SuspensionWarningDialog } from "./SuspensionWarningDialog";

const styles = stylex.create({
  jersey: {
    minWidth: 44,
    paddingInline: spacingVars["--spacing-2"],
    paddingBlock: spacingVars["--spacing-1"],
    borderRadius: radiusVars["--radius-element"],
    borderWidth: borderVars["--border-width"],
    borderStyle: "solid",
    borderColor: colorVars["--color-border-emphasized"],
    backgroundColor: colorVars["--color-background-surface"],
    flexShrink: 0,
  },
  subRole: {
    minWidth: 68,
    flexShrink: 0,
  },
  cardSwatch: {
    width: 13,
    height: 18,
    borderRadius: 2,
    flexShrink: 0,
  },
  yellowCard: {
    backgroundColor: colorVars["--color-warning"],
  },
  redCard: {
    backgroundColor: colorVars["--color-error"],
  },
  goalFrame: {
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderRightWidth: 3,
    borderBottomWidth: 0,
    borderStyle: "solid",
    borderColor: colorVars["--color-border-emphasized"],
    borderTopLeftRadius: radiusVars["--radius-inner"],
    borderTopRightRadius: radiusVars["--radius-inner"],
    padding: spacingVars["--spacing-1"],
    backgroundColor: colorVars["--color-background-surface"],
    flexShrink: 0,
  },
  goalCell: {
    borderRadius: radiusVars["--radius-inner"],
    borderWidth: borderVars["--border-width"],
    borderStyle: "solid",
    borderColor: colorVars["--color-border"],
    backgroundColor: colorVars["--color-background-muted"],
  },
  goalCellGoal: {
    borderColor: colorVars["--color-success"],
    backgroundColor: colorVars["--color-success"],
    color: colorVars["--color-on-success"],
  },
  goalCellSaved: {
    borderColor: colorVars["--color-warning"],
    backgroundColor: colorVars["--color-warning"],
    color: colorVars["--color-on-warning"],
  },
});

const GROUP_META = {
  attack: { color: "orange", Icon: Bolt },
  defense: { color: "blue", Icon: Shield },
  sanction: { color: "red", Icon: TriangleAlert },
  substitution: { color: "green", Icon: ArrowLeftRight },
} as const satisfies Record<
  EventGroup,
  { color: "orange" | "blue" | "red" | "green"; Icon: typeof Bolt }
>;

export function VoiceReviewDialog({
  review,
  getPlayerLabel,
}: {
  review: VoiceReview;
  getPlayerLabel: (playerId: ClientId) => string;
}) {
  const {
    warning,
    disabled,
    saveBlocked,
    waiting,
    transcript,
    error,
    draft,
    players,
    notes,
    reason,
    save,
    discard,
    retry,
    canRetry,
  } = review;
  if (warning)
    return (
      <SuspensionWarningDialog
        open
        getPlayerLabel={getPlayerLabel}
        playerLabel={getPlayerLabel(warning.participantId)}
        isBlocked={disabled}
        suspensions={warning.suspensions}
        onCancel={warning.back}
        onContinue={warning.proceed}
        onEndAndContinue={warning.end}
      />
    );
  return (
    <FullscreenModal
      isOpen
      title="Voice event"
      onClose={() => {
        if (!waiting) discard();
      }}
    >
      <MatchSyncFailureCallout />
      {error && <Banner status="error" role="alert" title={error} />}
      {draft ? (
        <Stack gap={3}>
          <ParsedEventCard draft={draft} players={players} />
          <ReviewNotes notes={notes} />
          <Stack gap={2}>
            <Button
              isDisabled={disabled || waiting || saveBlocked}
              variant="primary"
              icon={<Check size={18} aria-hidden />}
              onClick={() => save()}
            >
              {waiting ? "Ending suspension…" : "Save event"}
            </Button>
            <Button isDisabled={waiting} variant="secondary" onClick={discard}>
              Discard
            </Button>
          </Stack>
        </Stack>
      ) : reason ? (
        <Stack gap={3}>
          <Stack gap={2}>
            <Banner
              status="warning"
              role="status"
              title="Couldn’t match event"
              description={reason}
            />
            {transcript && (
              <Text type="supporting" color="secondary" display="block">
                Heard “{transcript}”
              </Text>
            )}
          </Stack>
          <Stack gap={2}>
            <Button
              isDisabled={!canRetry}
              variant="primary"
              icon={<RotateCcw size={18} aria-hidden />}
              onClick={retry}
            >
              Try again
            </Button>
            <Button isDisabled={waiting} variant="secondary" onClick={discard}>
              Discard
            </Button>
          </Stack>
        </Stack>
      ) : (
        <Stack gap={3}>
          <Card variant="muted">
            <Stack direction="horizontal" align="center" gap={3} role="status">
              <Spinner size="md" aria-label="Matching voice event" />
              <Text type="body">Matching…</Text>
            </Stack>
          </Card>
          <Button isDisabled={waiting} variant="secondary" onClick={discard}>
            Discard
          </Button>
        </Stack>
      )}
    </FullscreenModal>
  );
}

function ParsedEventCard({
  draft,
  players,
}: {
  draft: PlayerEventDraft;
  players: VoiceReview["players"];
}) {
  const eventGroup = eventGroupFor(draft.eventType);
  const { color, Icon } = GROUP_META[eventGroup];
  const shotOutcome =
    draft.eventType === "shot" ? formatShotOutcome(draft.event) : null;

  return (
    <Card variant="muted" data-testid="voice-review-event">
      <Stack gap={3}>
        <Stack
          direction="horizontal"
          justify="between"
          align="center"
          gap={2}
          wrap="wrap"
        >
          <Token
            size="sm"
            color={color}
            icon={<Icon size={14} aria-hidden />}
            label={EVENT_GROUP_LABELS[eventGroup]}
          />
          {shotOutcome && (
            <Token
              size="sm"
              color={shotOutcome.tone}
              icon={
                draft.eventType === "shot" && draft.event.outcome === "goal" ? (
                  <Check size={14} aria-hidden />
                ) : undefined
              }
              label={shotOutcome.label}
            />
          )}
          {draft.eventType === "twoMinuteSuspension" && (
            <Token
              size="sm"
              color="red"
              icon={<Timer size={14} aria-hidden />}
              label="2 min"
            />
          )}
        </Stack>

        {draft.eventType === "substitution" ? (
          <SubstitutionBody
            playerIn={resolveVoicePlayer(draft.event.playerIn, players)}
            playerOut={resolveVoicePlayer(draft.player, players)}
          />
        ) : (
          <Stack gap={2}>
            <Stack direction="horizontal" align="center" gap={2}>
              {(draft.eventType === "yellowCard" ||
                draft.eventType === "redCard") && (
                <Stack
                  aria-hidden="true"
                  xstyle={[
                    styles.cardSwatch,
                    draft.eventType === "redCard"
                      ? styles.redCard
                      : styles.yellowCard,
                  ]}
                />
              )}
              <Heading level={3}>{eventLabels[draft.eventType]}</Heading>
            </Stack>
            <PlayerRow player={resolveVoicePlayer(draft.player, players)} />
          </Stack>
        )}

        {draft.eventType === "shot" && <ShotDetails shot={draft.event} />}

        {draft.eventType === "twoMinuteSuspension" &&
          draft.event.servedBy !== draft.player && (
            <>
              <Divider />
              <Stack gap={1.5}>
                <Text type="supporting" color="secondary" display="block">
                  Served by
                </Text>
                <PlayerRow
                  player={resolveVoicePlayer(draft.event.servedBy, players)}
                />
              </Stack>
            </>
          )}
      </Stack>
    </Card>
  );
}

function PlayerRow({
  player,
}: {
  player: { number: number; name: string | null };
}) {
  return (
    <Stack direction="horizontal" align="center" gap={2}>
      <Stack align="center" justify="center" xstyle={styles.jersey}>
        <Text type="label" weight="bold" hasTabularNumbers>
          #{player.number}
        </Text>
      </Stack>
      {player.name && (
        <StackItem size="fill">
          <Text type="large" weight="semibold" display="block">
            {player.name}
          </Text>
        </StackItem>
      )}
    </Stack>
  );
}

function SubstitutionBody({
  playerIn,
  playerOut,
}: {
  playerIn: { number: number; name: string | null };
  playerOut: { number: number; name: string | null };
}) {
  return (
    <Stack gap={2}>
      <Stack direction="horizontal" align="center" gap={2}>
        <Stack xstyle={styles.subRole}>
          <Token
            size="sm"
            color="green"
            icon={<ArrowRight size={14} aria-hidden />}
            label="In"
          />
        </Stack>
        <StackItem size="fill">
          <PlayerRow player={playerIn} />
        </StackItem>
      </Stack>
      <Stack direction="horizontal" align="center" gap={2}>
        <Stack xstyle={styles.subRole}>
          <Token
            size="sm"
            color="gray"
            icon={<ArrowLeft size={14} aria-hidden />}
            label="Out"
          />
        </Stack>
        <StackItem size="fill">
          <PlayerRow player={playerOut} />
        </StackItem>
      </Stack>
    </Stack>
  );
}

function ShotDetails({ shot }: { shot: Shot }) {
  const originLabel =
    shot.situation && shot.situation !== "openPlay"
      ? SHOT_SITUATION_LABELS[shot.situation]
      : shot.zone
        ? SHOT_ZONE_LABELS[shot.zone]
        : "Not set";
  return (
    <>
      <Divider />
      <Stack direction="horizontal" justify="between" align="center" gap={3}>
        <StackItem size="fill">
          <Stack gap={2}>
            <DetailField label="Origin" value={originLabel} />
            {shot.situation === "fastBreak" && shot.zone && (
              <DetailField label="Zone" value={SHOT_ZONE_LABELS[shot.zone]} />
            )}
            {shot.aim && (
              <DetailField label="Target" value={SHOT_AIM_LABELS[shot.aim]} />
            )}
          </Stack>
        </StackItem>
        {shot.aim && (
          <GoalAimPreview aim={shot.aim} goal={shot.outcome === "goal"} />
        )}
      </Stack>
    </>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <Stack gap={0.5}>
      <Text type="supporting" color="secondary" display="block">
        {label}
      </Text>
      <Text type="label" weight="semibold" display="block">
        {value}
      </Text>
    </Stack>
  );
}

function GoalAimPreview({ aim, goal }: { aim: ShotAim; goal: boolean }) {
  return (
    <Stack
      aria-hidden="true"
      data-testid="voice-goal-grid"
      data-aim={aim}
      xstyle={styles.goalFrame}
    >
      <Grid columns={3} gap={1} width={104}>
        {shotAimSchema.options.map((cell) => {
          const active = cell === aim;
          return (
            <Stack
              key={cell}
              height={22}
              align="center"
              justify="center"
              data-active={active || undefined}
              xstyle={[
                styles.goalCell,
                active && (goal ? styles.goalCellGoal : styles.goalCellSaved),
              ]}
            >
              {active &&
                (goal ? (
                  <Check size={12} aria-hidden />
                ) : (
                  <CircleDot size={12} aria-hidden />
                ))}
            </Stack>
          );
        })}
      </Grid>
    </Stack>
  );
}

function ReviewNotes({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null;
  if (notes.length === 1) {
    return <Banner status="warning" title={notes[0]} />;
  }
  return (
    <Banner status="warning" title="Check details" collapsible={false}>
      <Stack gap={1}>
        {notes.map((note) => (
          <Text key={note} type="supporting" display="block">
            {note}
          </Text>
        ))}
      </Stack>
    </Banner>
  );
}
