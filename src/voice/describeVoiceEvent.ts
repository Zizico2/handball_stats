import type {
  EventGroup,
  PlayerEventDraft,
  Shot,
  ShotAim,
  ShotDirection,
  ShotPosition,
} from "@/datamodel";
import { eventLabels } from "@/lib/display/eventLabels";
import type { VoiceMatchContext } from "./buildVoiceDraft";

export const EVENT_GROUP_LABELS: Record<EventGroup, string> = {
  attack: "Attack",
  defense: "Defense",
  sanction: "Sanction",
  substitution: "Substitution",
};

export const SHOT_POSITION_LABELS: Record<ShotPosition, string> = {
  "9m+": "9m+",
  "6m+": "6m+",
  penetration: "Penetration",
  rightWing: "Right wing",
  leftWing: "Left wing",
  pivot: "Pivot",
  other: "Other",
};

export const SHOT_DIRECTION_LABELS: Record<ShotDirection, string> = {
  OnTarget: "On target",
  OffTarget: "Off target",
  Post: "Post",
  Blocked: "Blocked",
};

export const SHOT_AIM_LABELS: Record<ShotAim, string> = {
  TopLeft: "Top left",
  TopCenter: "Top center",
  TopRight: "Top right",
  MiddleLeft: "Middle left",
  MiddleCenter: "Middle center",
  MiddleRight: "Middle right",
  BottomLeft: "Bottom left",
  BottomCenter: "Bottom center",
  BottomRight: "Bottom right",
};

const SHOT_SUMMARY_RESULTS: Record<ShotDirection, string> = {
  OnTarget: "on target",
  OffTarget: "miss",
  Post: "post",
  Blocked: "blocked",
};

export type ShotOutcomeTone = "green" | "yellow" | "orange" | "gray";

export function formatShotOutcome(shot: Pick<Shot, "goal" | "direction">): {
  label: string;
  tone: ShotOutcomeTone;
} {
  if (shot.goal) return { label: "Goal", tone: "green" };
  switch (shot.direction) {
    case "OnTarget":
      return { label: "No goal", tone: "yellow" };
    case "OffTarget":
      return { label: "Miss", tone: "gray" };
    case "Post":
      return { label: "Post", tone: "orange" };
    case "Blocked":
      return { label: "Blocked", tone: "gray" };
  }
}

export function resolveVoicePlayer(
  number: number,
  players: ReadonlyArray<{ number: number; name: string }>,
): { number: number; name: string | null } {
  const name =
    players.find((item) => item.number === number)?.name.trim() ?? "";
  return { number, name: name || null };
}

function playerLabel(number: number, context: VoiceMatchContext): string {
  const player = resolveVoicePlayer(number, context.players);
  return player.name ? `#${player.number} ${player.name}` : `#${player.number}`;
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
      : SHOT_SUMMARY_RESULTS[draft.event.direction];
    const position = draft.event.position
      ? `, ${SHOT_POSITION_LABELS[draft.event.position].toLowerCase()}`
      : "";
    const aim = draft.event.aim
      ? `, ${SHOT_AIM_LABELS[draft.event.aim].toLowerCase()}`
      : "";
    return `${playerLabel(draft.player, context)} shot, ${result}${position}${aim}`;
  }
  if (draft.eventType === "twoMinuteSuspension") {
    const server =
      draft.event.servedBy === draft.player
        ? ""
        : `, served by ${playerLabel(draft.event.servedBy, context)}`;
    return `${playerLabel(draft.player, context)} 2 min suspension${server}`;
  }
  return `${playerLabel(draft.player, context)} ${eventLabels[draft.eventType]}`;
}
