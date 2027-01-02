import type { EventGroup, PlayerEventDraft, Shot } from "@/datamodel";
import {
  eventLabels,
  SHOT_AIM_LABELS,
  SHOT_OUTCOME_LABELS,
  SHOT_SITUATION_LABELS,
  SHOT_ZONE_LABELS,
} from "@/lib/display/eventLabels";
import type { VoiceMatchContext } from "./buildVoiceDraft";

export {
  SHOT_AIM_LABELS,
  SHOT_OUTCOME_LABELS,
  SHOT_SITUATION_LABELS,
  SHOT_ZONE_LABELS,
};

export const EVENT_GROUP_LABELS: Record<EventGroup, string> = {
  attack: "Attack",
  defense: "Defense",
  sanction: "Sanction",
  substitution: "Substitution",
};

export type ShotOutcomeTone = "green" | "yellow" | "orange" | "gray";

export function formatShotOutcome(shot: Pick<Shot, "outcome">): {
  label: string;
  tone: ShotOutcomeTone;
} {
  switch (shot.outcome) {
    case "goal":
      return { label: "Goal", tone: "green" };
    case "saved":
      return { label: "Saved", tone: "yellow" };
    case "missed":
      return { label: "Missed", tone: "gray" };
    case "post":
      return { label: "Post", tone: "orange" };
    case "blocked":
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
    const result = SHOT_OUTCOME_LABELS[draft.event.outcome].toLowerCase();
    const situation =
      draft.event.situation && draft.event.situation !== "openPlay"
        ? `, ${SHOT_SITUATION_LABELS[draft.event.situation].toLowerCase()}`
        : "";
    const zone = draft.event.zone
      ? `, ${SHOT_ZONE_LABELS[draft.event.zone].toLowerCase()}`
      : "";
    const aim = draft.event.aim
      ? `, ${SHOT_AIM_LABELS[draft.event.aim].toLowerCase()}`
      : "";
    return `${playerLabel(draft.player, context)} shot, ${result}${situation}${zone}${aim}`;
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
