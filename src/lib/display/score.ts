import type { MatchEvent } from "@/datamodel";
export function matchScore(playerGoals: number, events: MatchEvent[] = []) {
  const raw = { us: playerGoals, opponent: 0 };
  for (const e of events) raw[e.team] += e.scoreDelta;
  // Player events and match events can reach a polling client in either order.
  return { us: Math.max(0, raw.us), opponent: raw.opponent };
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
