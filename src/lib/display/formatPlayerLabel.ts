import type { ClientId } from "@/datamodel";

interface PlayerLike {
  id?: ClientId;
  number: number;
  name: string;
  teamId?: ClientId;
}

export function formatPlayerLabel(
  number: number,
  players?: PlayerLike[],
  teamId?: ClientId,
): string {
  if (!players) {
    return `#${number}`;
  }

  const player = players.find(
    (p) => p.number === number && (teamId === undefined || p.teamId === teamId),
  );

  return player ? `#${player.number} ${player.name}` : `#${number}`;
}

export function formatPlayerLabelById(
  playerId: ClientId,
  players?: ReadonlyArray<{ id: ClientId; number: number; name: string }>,
): string {
  const player = players?.find((p) => p.id === playerId);
  return player ? `#${player.number} ${player.name}` : playerId;
}

export function buildPlayerLabelByIdMap(
  players: ReadonlyArray<{ id: ClientId; number: number; name: string }>,
): Record<ClientId, string> {
  return Object.fromEntries(
    players.map((player) => [player.id, `#${player.number} ${player.name}`]),
  ) as Record<ClientId, string>;
}
