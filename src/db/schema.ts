import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const teams = sqliteTable(
  "teams",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    clientId: text("client_id").notNull(),
    name: text().notNull(),
  },
  (table) => [
    uniqueIndex("teams_user_id_client_id_uq").on(table.userId, table.clientId),
    uniqueIndex("teams_user_id_id_uq").on(table.userId, table.id),
  ],
);

export const teamPlayers = sqliteTable(
  "team_players",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    clientId: text("client_id").notNull(),
    teamId: integer("team_id").notNull(),
    name: text().notNull(),
    number: integer().notNull(),
    isGoalkeeper: integer("is_goalkeeper", { mode: "boolean" })
      .notNull()
      .default(false),
    archivedAt: text("archived_at"),
  },
  (table) => [
    uniqueIndex("team_players_user_id_client_id_uq").on(
      table.userId,
      table.clientId,
    ),
    uniqueIndex("team_players_user_id_id_uq").on(table.userId, table.id),
    foreignKey({
      columns: [table.userId, table.teamId],
      foreignColumns: [teams.userId, teams.id],
    }),
  ],
);

export const quickSubPairs = sqliteTable(
  "quick_sub_pairs",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    clientId: text("client_id").notNull(),
    teamId: integer("team_id").notNull(),
    playerAId: integer("player_a_id").notNull(),
    playerBId: integer("player_b_id").notNull(),
  },
  (table) => [
    uniqueIndex("quick_sub_pairs_user_id_client_id_uq").on(
      table.userId,
      table.clientId,
    ),
    foreignKey({
      columns: [table.userId, table.teamId],
      foreignColumns: [teams.userId, teams.id],
    }),
    foreignKey({
      columns: [table.userId, table.playerAId],
      foreignColumns: [teamPlayers.userId, teamPlayers.id],
    }),
    foreignKey({
      columns: [table.userId, table.playerBId],
      foreignColumns: [teamPlayers.userId, teamPlayers.id],
    }),
  ],
);

export const games = sqliteTable(
  "games",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    clientId: text("client_id").notNull(),
    homeTeamId: integer("home_team_id").notNull(),
    createdAt: text("created_at").notNull(),
    opponentName: text("opponent_name").notNull().default("Opponent"),
    isHome: integer("is_home", { mode: "boolean" }).notNull().default(true),
    halfDurationMinutes: integer("half_duration_minutes").notNull().default(30),
    matchMode: text("match_mode", { enum: ["match", "practice"] })
      .notNull()
      .default("match"),
    clockPhase: text("clock_phase").notNull().default("notStarted"),
    clockAccumulatedMs: integer("clock_accumulated_ms").notNull().default(0),
    clockRunningSinceMs: integer("clock_running_since_ms"),
    firstHalfDurationMs: integer("first_half_duration_ms"),
    clockVersion: integer("clock_version").notNull().default(0),
  },
  (table) => [
    uniqueIndex("games_user_id_client_id_uq").on(table.userId, table.clientId),
    uniqueIndex("games_user_id_id_uq").on(table.userId, table.id),
    foreignKey({
      columns: [table.userId, table.homeTeamId],
      foreignColumns: [teams.userId, teams.id],
    }),
  ],
);

export const gamePlayers = sqliteTable(
  "game_players",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    gameId: integer("game_id").notNull(),
    teamPlayerId: integer("team_player_id").notNull(),
    name: text().notNull(),
    number: integer().notNull(),
    isGoalkeeper: integer("is_goalkeeper", { mode: "boolean" })
      .notNull()
      .default(false),
  },
  (table) => [
    index("game_players_user_id_game_id_idx").on(table.userId, table.gameId),
    uniqueIndex("game_players_user_id_game_id_team_player_id_uq").on(
      table.userId,
      table.gameId,
      table.teamPlayerId,
    ),
    foreignKey({
      columns: [table.userId, table.gameId],
      foreignColumns: [games.userId, games.id],
    }),
    foreignKey({
      columns: [table.userId, table.teamPlayerId],
      foreignColumns: [teamPlayers.userId, teamPlayers.id],
    }),
  ],
);

export const gameLineups = sqliteTable(
  "game_lineups",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    gameId: integer("game_id").notNull(),
    half: text("half", { enum: ["firstHalf", "secondHalf"] }).notNull(),
    playerId: integer("player_id").notNull(),
  },
  (table) => [
    uniqueIndex("game_lineups_user_game_half_player_uq").on(
      table.userId,
      table.gameId,
      table.half,
      table.playerId,
    ),
    index("game_lineups_user_game_idx").on(table.userId, table.gameId),
    foreignKey({
      columns: [table.userId, table.gameId],
      foreignColumns: [games.userId, games.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.userId, table.playerId],
      foreignColumns: [teamPlayers.userId, teamPlayers.id],
    }),
    check(
      "game_lineups_half_check",
      sql.raw(`\`${table.half.name}\` IN ('firstHalf', 'secondHalf')`),
    ),
  ],
);

export const activeGame = sqliteTable(
  "active_game",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    gameId: integer("game_id").notNull(),
    homeTeamId: integer("home_team_id").notNull(),
  },
  (table) => [
    uniqueIndex("active_game_user_id_uq").on(table.userId),
    foreignKey({
      columns: [table.userId, table.gameId],
      foreignColumns: [games.userId, games.id],
    }),
    foreignKey({
      columns: [table.userId, table.homeTeamId],
      foreignColumns: [teams.userId, teams.id],
    }),
  ],
);

// One row per user, reused each UTC day.
export const voiceUsage = sqliteTable(
  "voice_usage",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    day: text().notNull(),
    requests: integer().notNull(),
  },
  (table) => [uniqueIndex("voice_usage_user_id_uq").on(table.userId)],
);

export const gameEvents = sqliteTable(
  "game_events",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    clientId: text("client_id").notNull(),
    gameId: integer("game_id").notNull(),
    half: text("half", { enum: ["firstHalf", "secondHalf"] }).notNull(),
    elapsedSeconds: integer("elapsed_seconds").notNull(),
    eventType: text("event_type").notNull(),
    team: text("team", { enum: ["us", "opponent"] })
      .notNull()
      .default("us"),
    playerId: integer("player_id"),
    shotOutcome: text("shot_outcome"),
    shotSituation: text("shot_situation"),
    shotZone: text("shot_zone"),
    shotAim: text("shot_aim"),
    substitutionPlayerInId: integer("substitution_player_in_id"),
    suspensionServedById: integer("suspension_served_by_id"),
    suspensionEndedSuspensionId: text("suspension_ended_suspension_id"),
    scoreDelta: integer("score_delta").$type<1 | -1>(),
    note: text("note"),
  },
  (table) => [
    uniqueIndex("game_events_user_id_client_id_uq").on(
      table.userId,
      table.clientId,
    ),
    uniqueIndex("game_events_user_id_ended_suspension_uq").on(
      table.userId,
      table.suspensionEndedSuspensionId,
    ),
    index("game_events_user_id_game_id_idx").on(table.userId, table.gameId),
    index("game_events_user_id_player_id_idx").on(table.userId, table.playerId),
    foreignKey({
      columns: [table.userId, table.gameId],
      foreignColumns: [games.userId, games.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.userId, table.playerId],
      foreignColumns: [teamPlayers.userId, teamPlayers.id],
    }),
    foreignKey({
      columns: [table.userId, table.substitutionPlayerInId],
      foreignColumns: [teamPlayers.userId, teamPlayers.id],
    }),
    foreignKey({
      columns: [table.userId, table.suspensionServedById],
      foreignColumns: [teamPlayers.userId, teamPlayers.id],
    }),
    check(
      "game_events_half_check",
      sql.raw(`\`${table.half.name}\` IN ('firstHalf', 'secondHalf')`),
    ),
    check(
      "game_events_team_check",
      sql.raw(`\`${table.team.name}\` IN ('us', 'opponent')`),
    ),
    check(
      "game_events_elapsed_nonnegative",
      sql.raw(`\`${table.elapsedSeconds.name}\` >= 0`),
    ),
    check(
      "game_events_type_valid",
      sql.raw(
        `\`${table.eventType.name}\` IN ('shot', 'provoked7meter', 'provoked2min', 'travelling', 'dribbleFault', 'offensiveFoul', 'lostBall', 'interception', 'sevenMeterConceded', 'oneOnOneLost', 'blockedShot', 'offensiveFoulDrawn', 'redCard', 'yellowCard', 'twoMinuteSuspension', 'twoMinuteSuspensionEnded', 'substitution', 'opponentGoal', 'scoreAdjustment')`,
      ),
    ),
    check(
      "game_events_player_required_for_player_events",
      sql.raw(
        `\`${table.eventType.name}\` IN ('opponentGoal', 'scoreAdjustment') OR \`${table.playerId.name}\` IS NOT NULL`,
      ),
    ),
    check(
      "game_events_player_null_for_score_events",
      sql.raw(
        `\`${table.eventType.name}\` NOT IN ('opponentGoal', 'scoreAdjustment') OR \`${table.playerId.name}\` IS NULL`,
      ),
    ),
    check(
      "game_events_team_us_for_player_events",
      sql.raw(
        `\`${table.eventType.name}\` IN ('opponentGoal', 'scoreAdjustment') OR \`${table.team.name}\` = 'us'`,
      ),
    ),
    check(
      "shot_outcome_required_for_shot",
      sql.raw(
        `\`${table.eventType.name}\` != 'shot' OR \`${table.shotOutcome.name}\` IS NOT NULL`,
      ),
    ),
    check(
      "shot_fields_null_for_non_shot",
      sql.raw(
        `\`${table.eventType.name}\` = 'shot' OR (\`${table.shotOutcome.name}\` IS NULL AND \`${table.shotSituation.name}\` IS NULL AND \`${table.shotZone.name}\` IS NULL AND \`${table.shotAim.name}\` IS NULL)`,
      ),
    ),
    check(
      "shot_outcome_valid",
      sql.raw(
        `\`${table.shotOutcome.name}\` IS NULL OR \`${table.shotOutcome.name}\` IN ('goal', 'saved', 'missed', 'blocked', 'post')`,
      ),
    ),
    check(
      "shot_situation_valid",
      sql.raw(
        `\`${table.shotSituation.name}\` IS NULL OR \`${table.shotSituation.name}\` IN ('openPlay', 'fastBreak', 'sevenMeter', 'freeThrow', 'throwIn', 'emptyNet')`,
      ),
    ),
    check(
      "shot_zone_valid",
      sql.raw(
        `\`${table.shotZone.name}\` IS NULL OR \`${table.shotZone.name}\` IN ('9m', '6m', 'penetration', 'leftWing', 'rightWing', 'pivot', 'unknown')`,
      ),
    ),
    check(
      "shot_aim_valid",
      sql.raw(
        `\`${table.shotAim.name}\` IS NULL OR \`${table.shotAim.name}\` IN ('TopLeft', 'TopCenter', 'TopRight', 'MiddleLeft', 'MiddleCenter', 'MiddleRight', 'BottomLeft', 'BottomCenter', 'BottomRight')`,
      ),
    ),
    check(
      "shot_aim_requires_on_target",
      sql.raw(
        `\`${table.shotAim.name}\` IS NULL OR \`${table.shotOutcome.name}\` IN ('goal', 'saved')`,
      ),
    ),
    check(
      "shot_zone_null_for_zoneless_situation",
      sql.raw(
        `\`${table.shotSituation.name}\` IS NULL OR \`${table.shotSituation.name}\` NOT IN ('sevenMeter', 'freeThrow', 'throwIn', 'emptyNet') OR \`${table.shotZone.name}\` IS NULL`,
      ),
    ),
    check(
      "substitution_player_in_id_required",
      sql.raw(
        `\`${table.eventType.name}\` != 'substitution' OR \`${table.substitutionPlayerInId.name}\` IS NOT NULL`,
      ),
    ),
    check(
      "substitution_player_in_id_null_for_other",
      sql.raw(
        `\`${table.eventType.name}\` = 'substitution' OR \`${table.substitutionPlayerInId.name}\` IS NULL`,
      ),
    ),
    check(
      "suspension_served_by_id_required",
      sql.raw(
        `\`${table.eventType.name}\` != 'twoMinuteSuspension' OR \`${table.suspensionServedById.name}\` IS NOT NULL`,
      ),
    ),
    check(
      "suspension_served_by_id_null_for_other",
      sql.raw(
        `\`${table.eventType.name}\` = 'twoMinuteSuspension' OR \`${table.suspensionServedById.name}\` IS NULL`,
      ),
    ),
    check(
      "suspension_end_reference_required",
      sql.raw(
        `\`${table.eventType.name}\` != 'twoMinuteSuspensionEnded' OR \`${table.suspensionEndedSuspensionId.name}\` IS NOT NULL`,
      ),
    ),
    check(
      "suspension_end_reference_null_for_other",
      sql.raw(
        `\`${table.eventType.name}\` = 'twoMinuteSuspensionEnded' OR \`${table.suspensionEndedSuspensionId.name}\` IS NULL`,
      ),
    ),
    check(
      "score_delta_required_for_score_events",
      sql.raw(
        `\`${table.eventType.name}\` NOT IN ('opponentGoal', 'scoreAdjustment') OR \`${table.scoreDelta.name}\` IN (1, -1)`,
      ),
    ),
    check(
      "score_fields_null_for_non_score_events",
      sql.raw(
        `\`${table.eventType.name}\` IN ('opponentGoal', 'scoreAdjustment') OR (\`${table.scoreDelta.name}\` IS NULL AND \`${table.note.name}\` IS NULL)`,
      ),
    ),
    check(
      "opponent_goal_invariants",
      sql.raw(
        `\`${table.eventType.name}\` != 'opponentGoal' OR (\`${table.team.name}\` = 'opponent' AND \`${table.scoreDelta.name}\` = 1)`,
      ),
    ),
  ],
);

export const voiceMinutes = sqliteTable(
  "voice_minutes",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    minute: text().notNull(),
    requests: integer().notNull(),
  },
  (table) => [uniqueIndex("voice_minutes_user_id_uq").on(table.userId)],
);
