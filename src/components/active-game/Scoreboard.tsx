import { Grid } from "@astryxdesign/core/Grid";
import { Stack, StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import * as stylex from "@stylexjs/stylex";
import { type ReactNode, useState } from "react";
import { useMatch } from "@/components/MatchProvider";
import { Action, Picker } from "@/components/ui/Court";
import type { ActiveGame, GameEvent, ScoreCommand } from "@/datamodel";
import { getStaleMatchConflictMessage } from "@/lib/activeMatchSync";
import { createClientId } from "@/lib/clientId";
import { countGoals } from "@/lib/display/countGoals";
import { matchScore } from "@/lib/display/score";
import { recordScoreMutation } from "@/sdk/client";
import { useAppCollections } from "@/useAppCollections";

const styles = stylex.create({
  score: {
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    fontSize: "1.5rem",
  },
  oppGoal: {
    minHeight: 56,
    whiteSpace: "nowrap",
    paddingInline: 12,
  },
});

export function Scoreboard({
  game,
  name,
  events,
  disabled,
  reductions,
  renderClock,
}: {
  game: ActiveGame;
  name: string;
  events: readonly GameEvent[];
  disabled: boolean;
  reductions: number;
  /** Renders the clock with the opponent-goal tile so both share one row. */
  renderClock: (opponentGoal: ReactNode) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { beginMatchSaving, markMatchSaved, markMatchFailed } =
    useMatch().actions;
  const { gameEventsCollection } = useAppCollections();
  const goals = countGoals(events);
  const score = matchScore(events);
  const names = { us: name, opponent: game.opponentName ?? "Opponent" };
  const sides: ScoreCommand["team"][] =
    game.isHome === false ? ["opponent", "us"] : ["us", "opponent"];
  const phase = game.clock.phase;
  async function save(command: ScoreCommand) {
    beginMatchSaving();
    try {
      await recordScoreMutation(game.gameId, command);
      await gameEventsCollection.utils.refetch();
      setNote("");
      markMatchSaved();
    } catch (error) {
      if (getStaleMatchConflictMessage(error)) {
        void gameEventsCollection.utils.refetch();
        markMatchFailed("Score or half changed. Check the scoreboard.", null);
      } else markMatchFailed("Could not save score.", () => void save(command));
    }
  }
  function change(
    team: ScoreCommand["team"],
    scoreDelta: 1 | -1,
    eventType: ScoreCommand["eventType"] = "scoreAdjustment",
  ) {
    if (phase === "notStarted" || disabled) return;
    void save({
      id: createClientId(),
      half: phase === "halftime" ? "firstHalf" : phase,
      eventType,
      team,
      scoreDelta,
      note:
        eventType === "scoreAdjustment" ? note.trim() || undefined : undefined,
    });
  }
  const teams = sides.map((side, i) => (
    <StackItem key={side} size="fill">
      <Stack align="center" gap={1}>
        <Text type="supporting">
          {i === 0 ? "Home" : "Away"}
          {side === "us"
            ? game.matchMode === "practice"
              ? " · Practice"
              : " · Us"
            : ""}
        </Text>
        <Text type="label" maxLines={1}>
          {names[side]}
        </Text>
      </Stack>
    </StackItem>
  ));
  return (
    <>
      <Stack direction="horizontal" align="center" gap={2}>
        {teams[0]}
        <Stack align="center" gap={1}>
          <Action
            aria-label="Reconcile score"
            isDisabled={phase === "notStarted"}
            onClick={() => setOpen(true)}
          >
            <strong {...stylex.props(styles.score)}>
              {score[sides[0]]} – {score[sides[1]]}
            </strong>
          </Action>
          <Text type="supporting" maxLines={1}>
            {game.halfDurationMinutes ?? 30} min halves
            {reductions > 0 ? ` · −${reductions}` : ""}
          </Text>
        </Stack>
        {teams[1]}
      </Stack>
      {renderClock(
        phase === "firstHalf" || phase === "secondHalf" ? (
          <Action
            xstyle={styles.oppGoal}
            isDisabled={disabled}
            onClick={() => change("opponent", 1, "opponentGoal")}
          >
            Opp +1
          </Action>
        ) : null,
      )}
      <Picker
        title="Reconcile score"
        isOpen={open}
        onClose={() => {
          setOpen(false);
          setNote("");
        }}
      >
        <Text>Each tap updates the score. Player stats stay unchanged.</Text>
        <TextInput
          label="Reason (optional)"
          value={note}
          onChange={(v) => setNote(v.slice(0, 160))}
        />
        {sides.map((side) => {
          const base =
            side === "us"
              ? goals
              : events.filter((e) => e.eventType === "opponentGoal").length;
          return (
            <Stack key={side} gap={1}>
              <Text type="large">
                {names[side]} · {score[side]}
              </Text>
              <Text type="supporting">
                {side === "us" ? "Player goals" : "Opponent goals"} {base} ·
                Adjustments {score[side] - base}
              </Text>
              <Grid columns={2} gap={2}>
                {([-1, 1] as const).map((delta) => (
                  <Action
                    key={delta}
                    tile
                    aria-label={`${names[side]} ${delta === 1 ? "+1" : "-1"}`}
                    isDisabled={disabled || (delta === -1 && score[side] === 0)}
                    onClick={() => change(side, delta)}
                  >
                    {delta === 1 ? "+1" : "−1"}
                  </Action>
                ))}
              </Grid>
            </Stack>
          );
        })}
      </Picker>
    </>
  );
}
