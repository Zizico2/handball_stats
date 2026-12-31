// TODO: this should have more CHECK constraints, insuring invariants that the zod datamodel models.
// TODO: or split playerEvents into multiple tables for different event types, so that shot-specific fields are only present for shot events and the DB schema itself enforces this invariant, instead of relying on the application code to do so.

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

export const matchEvents = sqliteTable(
  "match_events",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    clientId: text("client_id").notNull(),
    gameId: integer("game_id").notNull(),
    half: text({ enum: ["firstHalf", "secondHalf"] }).notNull(),
    ellapsedSeconds: integer("ellapsed_seconds").notNull(),
    eventType: text("event_type", {
      enum: ["opponentGoal", "scoreAdjustment"],
    }).notNull(),
    team: text({ enum: ["us", "opponent"] }).notNull(),
    scoreDelta: integer("score_delta").$type<1 | -1>().notNull(),
    note: text(),
  },
  (t) => [
    uniqueIndex("match_events_user_client").on(t.userId, t.clientId),
    index("match_events_user_game").on(t.userId, t.gameId),
    foreignKey({
      columns: [t.userId, t.gameId],
      foreignColumns: [games.userId, games.id],
    }).onDelete("cascade"),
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

export const playerEvents = sqliteTable(
  "player_events",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    clientId: text("client_id").notNull(),
    playerId: integer("player_id").notNull(),
    gameId: integer("game_id").notNull(),
    ellapsedSeconds: integer("ellapsed_seconds").notNull(),
    eventType: text("event_type").notNull(),
    eventGroup: text("event_group").notNull(),
    half: text("half").notNull(),
    shotGoal: integer("shot_goal", { mode: "boolean" }),
    shotDirection: text("shot_direction"),
    shotAim: text("shot_aim"),
    shotPosition: text("shot_position"),
    substitutionPlayerInId: integer("substitution_player_in_id"),
    suspensionServedById: integer("suspension_served_by_id"),
    suspensionEndedSuspensionId: text("suspension_ended_suspension_id"),
  },
  (table) => [
    uniqueIndex("player_events_user_id_client_id_uq").on(
      table.userId,
      table.clientId,
    ),
    uniqueIndex("player_events_user_id_ended_suspension_uq").on(
      table.userId,
      table.suspensionEndedSuspensionId,
    ),
    index("player_events_user_id_player_id_idx").on(
      table.userId,
      table.playerId,
    ),
    foreignKey({
      columns: [table.userId, table.gameId],
      foreignColumns: [games.userId, games.id],
    }),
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
      "player_events_half_check",
      sql.raw(`\`${table.half.name}\` IN ('firstHalf', 'secondHalf')`),
    ),
    check(
      "shot_goal_required_for_shot",
      sql.raw(
        `\`${table.eventType.name}\` != 'shot' OR \`${table.shotGoal.name}\` IS NOT NULL`,
      ),
    ),
    check(
      "shot_direction_required_for_shot",
      sql.raw(
        `\`${table.eventType.name}\` != 'shot' OR \`${table.shotDirection.name}\` IS NOT NULL`,
      ),
    ),
    check(
      "shot_fields_null_for_non_shot",
      sql.raw(
        `\`${table.eventType.name}\` = 'shot' OR (\`${table.shotGoal.name}\` IS NULL AND \`${table.shotDirection.name}\` IS NULL AND \`${table.shotAim.name}\` IS NULL AND \`${table.shotPosition.name}\` IS NULL)`,
      ),
    ),
    check(
      "shot_direction_valid",
      sql.raw(
        `\`${table.shotDirection.name}\` IS NULL OR \`${table.shotDirection.name}\` IN ('OnTarget', 'OffTarget', 'Blocked', 'Post')`,
      ),
    ),
    check(
      "shot_position_valid",
      sql.raw(
        `\`${table.shotPosition.name}\` IS NULL OR \`${table.shotPosition.name}\` IN ('9m+', '6m+', 'penetration', 'rightWing', 'leftWing', 'pivot', 'other')`,
      ),
    ),
    check(
      "shot_aim_valid",
      sql.raw(
        `\`${table.shotAim.name}\` IS NULL OR \`${table.shotAim.name}\` IN ('TopLeft', 'TopCenter', 'TopRight', 'MiddleLeft', 'MiddleCenter', 'MiddleRight', 'BottomLeft', 'BottomCenter', 'BottomRight')`,
      ),
    ),
    check(
      "shot_goal_must_be_on_target",
      sql.raw(
        `\`${table.shotGoal.name}\` != 1 OR \`${table.shotDirection.name}\` = 'OnTarget'`,
      ),
    ),
    check(
      "shot_aim_requires_on_target",
      sql.raw(
        `\`${table.shotAim.name}\` IS NULL OR \`${table.shotDirection.name}\` = 'OnTarget'`,
      ),
    ),
    check(
      "substitution_player_in_id_required",
      sql.raw(
        `\`${table.eventType.name}\` != 'substitution' OR \`${table.substitutionPlayerInId.name}\` IS NOT NULL`,
      ),
    ),
    check(
      "suspension_served_by_id_required",
      sql.raw(
        `\`${table.eventType.name}\` != 'twoMinuteSuspension' OR \`${table.suspensionServedById.name}\` IS NOT NULL`,
      ),
    ),
    check(
      "suspension_end_reference_required",
      sql.raw(
        `\`${table.eventType.name}\` != 'twoMinuteSuspensionEnded' OR \`${table.suspensionEndedSuspensionId.name}\` IS NOT NULL`,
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
