import type {
  PlayerEventDraft,
  ShotAim,
  ShotDirection,
  ShotPosition,
} from "@/datamodel";
import type { VoiceMatchContext } from "./buildVoiceDraft";

const EVENT_LABELS: Record<PlayerEventDraft["eventType"], string> = {
  shot: "Shot",
  provoked7meter: "Provoked 7m",
  provoked2min: "Provoked 2 min",
  travelling: "Travelling",
  dribbleFault: "Dribble fault",
  forcing: "Forcing",
  lostBall: "Lost ball",
  interception: "Interception",
  sevenMeterConceded: "7m conceded",
  oneOnOneLost: "1-on-1 lost",
  blockedShot: "Blocked shot",
  offensiveFoul: "Offensive foul",
  redCard: "Red card",
  yellowCard: "Yellow card",
  twoMinuteSuspension: "2 min suspension",
  twoMinuteSuspensionEnded: "End 2 min",
  substitution: "Substitution",
};

const POSITION_LABELS: Record<ShotPosition, string> = {
  "9m+": "9m+",
  "6m+": "6m+",
  penetration: "penetration",
  rightWing: "right wing",
  leftWing: "left wing",
  pivot: "pivot",
  other: "other",
};

const SHOT_RESULTS: Record<ShotDirection, string> = {
  OnTarget: "on target",
  OffTarget: "miss",
  Post: "post",
  Blocked: "blocked",
};

const AIM_LABELS: Record<ShotAim, string> = {
  TopLeft: "top left",
  TopCenter: "top center",
  TopRight: "top right",
  MiddleLeft: "middle left",
  MiddleCenter: "middle center",
  MiddleRight: "middle right",
  BottomLeft: "bottom left",
  BottomCenter: "bottom center",
  BottomRight: "bottom right",
};

function playerLabel(number: number, context: VoiceMatchContext): string {
  const player = context.players.find((item) => item.number === number);
  return player?.name ? `#${number} ${player.name}` : `#${number}`;
}

export function describeVoiceEvent(
  draft: PlayerEventDraft,
  context: VoiceMatchContext,
): string {
  if (draft.eventType === "substitution") {
    return `${playerLabel(draft.event.playerIn, context)} in for ${playerLabel(draft.player, context)}`;
  }
  if (draft.eventType === "shot") {
    const result = draft.event.goal
      ? "goal"
      : SHOT_RESULTS[draft.event.direction];
    const aim = draft.event.aim ? `, ${AIM_LABELS[draft.event.aim]}` : "";
    return `${playerLabel(draft.player, context)} shot, ${result}, ${POSITION_LABELS[draft.event.position]}${aim}`;
  }
  if (draft.eventType === "twoMinuteSuspension") {
    const server =
      draft.event.servedBy === draft.player
        ? ""
        : `, served by ${playerLabel(draft.event.servedBy, context)}`;
    return `${playerLabel(draft.player, context)} 2 min suspension${server}`;
  }
  return `${playerLabel(draft.player, context)} ${EVENT_LABELS[draft.eventType]}`;
}
