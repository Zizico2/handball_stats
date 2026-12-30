import type { QuickSubPair, TeamPlayer } from "@/datamodel";

export function quickSubPairReferencesPlayer(
  pair: QuickSubPair,
  player: TeamPlayer,
): boolean {
  if (pair.teamId !== player.teamId) {
    return false;
  }

  const matchesA =
    pair.playerAId != null
      ? pair.playerAId === player.id
      : pair.playerNumberA === player.number;
  const matchesB =
    pair.playerBId != null
      ? pair.playerBId === player.id
      : pair.playerNumberB === player.number;

  return matchesA || matchesB;
}

export function filterQuickSubPairsForRoster(
  pairs: QuickSubPair[],
  players: TeamPlayer[],
): QuickSubPair[] {
  const rosterIds = new Set(
    players.map((player) => `${player.teamId}:${player.id}`),
  );
  const rosterNumbers = new Set(
    players.map((player) => `${player.teamId}:${player.number}`),
  );

  return pairs.filter((pair) => {
    const hasA =
      pair.playerAId != null
        ? rosterIds.has(`${pair.teamId}:${pair.playerAId}`)
        : rosterNumbers.has(`${pair.teamId}:${pair.playerNumberA}`);
    const hasB =
      pair.playerBId != null
        ? rosterIds.has(`${pair.teamId}:${pair.playerBId}`)
        : rosterNumbers.has(`${pair.teamId}:${pair.playerNumberB}`);
    return hasA && hasB;
  });
}
