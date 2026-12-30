import type { QuickSubPair, TeamPlayer } from "@/datamodel";

export function quickSubPairReferencesPlayer(
  pair: QuickSubPair,
  player: TeamPlayer,
): boolean {
  return (
    pair.teamId === player.teamId &&
    (pair.playerAId === player.id || pair.playerBId === player.id)
  );
}

export function filterQuickSubPairsForRoster(
  pairs: QuickSubPair[],
  players: TeamPlayer[],
): QuickSubPair[] {
  const rosterKeys = new Set(
    players.map((player) => `${player.teamId}:${player.id}`),
  );

  return pairs.filter(
    (pair) =>
      rosterKeys.has(`${pair.teamId}:${pair.playerAId}`) &&
      rosterKeys.has(`${pair.teamId}:${pair.playerBId}`),
  );
}
