export const GAME_EVENTS_CSV_COLUMN_KEYS = [
  "team",
  "playerId",
  "playerNumber",
  "playerName",
  "elapsedSeconds",
  "eventType",
  "half",
  "shotOutcome",
  "shotSituation",
  "shotZone",
  "shotAim",
  "substitutionPlayerInId",
  "substitutionPlayerInNumber",
  "substitutionPlayerInName",
  "suspensionServedById",
  "suspensionServedByNumber",
  "suspensionServedByName",
  "suspensionEndedSuspensionId",
  "scoreDelta",
  "note",
] as const;

export const PLAYER_EVENTS_CSV_COLUMN_KEYS = GAME_EVENTS_CSV_COLUMN_KEYS;
