import type { ClientId } from "@/datamodel";

interface PlayerLike {
  id?: ClientId | null;
  number: number;
  name: string;
  teamId?: ClientId;
}

export function formatPlayerLabel(
  number: number,
  players?: PlayerLike[],
  teamId?: ClientId,
  playerId?: ClientId | null,
): string {
  if (!players) {
    return `#${number}`;
  }

  if (playerId != null) {
    const byId = players.find(
      (p) => p.id === playerId && (teamId === undefined || p.teamId === teamId),
    );
    if (byId) {
      return `#${number} ${byId.name}`;
    }
  }

  const player = players.find(
    (p) => p.number === number && (teamId === undefined || p.teamId === teamId),
  );

  return player ? `#${player.number} ${player.name}` : `#${number}`;
}

export function buildPlayerLabelMap(
  players: Array<{ number: number; name: string }>,
): Record<number, string> {
  return Object.fromEntries(
    players.map((player) => [
      player.number,
      `#${player.number} ${player.name}`,
    ]),
  );
}

export function buildPlayerNameByIdMap(
  players: Array<{ id?: ClientId | null; name: string }>,
): Record<string, string> {
  const entries: Array<[string, string]> = [];
  for (const player of players) {
    if (player.id != null) {
      entries.push([player.id, player.name]);
    }
  }
  return Object.fromEntries(entries);
}
