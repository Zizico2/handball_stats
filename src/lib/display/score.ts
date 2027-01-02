import type { GameEvent } from "@/datamodel";

export function matchScore(events: readonly GameEvent[]) {
  const raw = { us: 0, opponent: 0 };
  for (const event of events) {
    if (event.eventType === "shot" && event.event.outcome === "goal") {
      raw.us += 1;
    } else if (
      event.eventType === "opponentGoal" ||
      event.eventType === "scoreAdjustment"
    ) {
      raw[event.team] += event.scoreDelta;
    }
  }
  return { us: Math.max(0, raw.us), opponent: Math.max(0, raw.opponent) };
}

export function scoreLine(
  name: string,
  game: { opponentName?: string; isHome?: boolean },
  score: { us: number; opponent: number },
) {
  const opponent = game.opponentName ?? "Opponent";
  return game.isHome === false
    ? `${opponent} ${score.opponent} – ${score.us} ${name}`
    : `${name} ${score.us} – ${score.opponent} ${opponent}`;
}
