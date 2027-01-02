CREATE TABLE `game_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`client_id` text NOT NULL,
	`game_id` integer NOT NULL,
	`half` text NOT NULL,
	`elapsed_seconds` integer NOT NULL,
	`event_type` text NOT NULL,
	`team` text DEFAULT 'us' NOT NULL,
	`player_id` integer,
	`shot_outcome` text,
	`shot_situation` text,
	`shot_zone` text,
	`shot_aim` text,
	`substitution_player_in_id` integer,
	`suspension_served_by_id` integer,
	`suspension_ended_suspension_id` text,
	`score_delta` integer,
	`note` text,
	CONSTRAINT `fk_game_events_user_id_game_id_games_user_id_id_fk` FOREIGN KEY (`user_id`,`game_id`) REFERENCES `games`(`user_id`,`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_game_events_user_id_player_id_team_players_user_id_id_fk` FOREIGN KEY (`user_id`,`player_id`) REFERENCES `team_players`(`user_id`,`id`),
	CONSTRAINT `fk_game_events_user_id_substitution_player_in_id_team_players_user_id_id_fk` FOREIGN KEY (`user_id`,`substitution_player_in_id`) REFERENCES `team_players`(`user_id`,`id`),
	CONSTRAINT `fk_game_events_user_id_suspension_served_by_id_team_players_user_id_id_fk` FOREIGN KEY (`user_id`,`suspension_served_by_id`) REFERENCES `team_players`(`user_id`,`id`),
	CONSTRAINT "game_events_half_check" CHECK(`half` IN ('firstHalf', 'secondHalf')),
	CONSTRAINT "game_events_team_check" CHECK(`team` IN ('us', 'opponent')),
	CONSTRAINT "game_events_elapsed_nonnegative" CHECK(`elapsed_seconds` >= 0),
	CONSTRAINT "game_events_type_valid" CHECK(`event_type` IN ('shot', 'provoked7meter', 'provoked2min', 'travelling', 'dribbleFault', 'offensiveFoul', 'lostBall', 'interception', 'sevenMeterConceded', 'oneOnOneLost', 'blockedShot', 'offensiveFoulDrawn', 'redCard', 'yellowCard', 'twoMinuteSuspension', 'twoMinuteSuspensionEnded', 'substitution', 'opponentGoal', 'scoreAdjustment')),
	CONSTRAINT "game_events_player_required_for_player_events" CHECK(`event_type` IN ('opponentGoal', 'scoreAdjustment') OR `player_id` IS NOT NULL),
	CONSTRAINT "game_events_player_null_for_score_events" CHECK(`event_type` NOT IN ('opponentGoal', 'scoreAdjustment') OR `player_id` IS NULL),
	CONSTRAINT "game_events_team_us_for_player_events" CHECK(`event_type` IN ('opponentGoal', 'scoreAdjustment') OR `team` = 'us'),
	CONSTRAINT "shot_outcome_required_for_shot" CHECK(`event_type` != 'shot' OR `shot_outcome` IS NOT NULL),
	CONSTRAINT "shot_fields_null_for_non_shot" CHECK(`event_type` = 'shot' OR (`shot_outcome` IS NULL AND `shot_situation` IS NULL AND `shot_zone` IS NULL AND `shot_aim` IS NULL)),
	CONSTRAINT "shot_outcome_valid" CHECK(`shot_outcome` IS NULL OR `shot_outcome` IN ('goal', 'saved', 'missed', 'blocked', 'post')),
	CONSTRAINT "shot_situation_valid" CHECK(`shot_situation` IS NULL OR `shot_situation` IN ('openPlay', 'fastBreak', 'sevenMeter', 'freeThrow', 'throwIn', 'emptyNet')),
	CONSTRAINT "shot_zone_valid" CHECK(`shot_zone` IS NULL OR `shot_zone` IN ('9m', '6m', 'penetration', 'leftWing', 'rightWing', 'pivot', 'unknown')),
	CONSTRAINT "shot_aim_valid" CHECK(`shot_aim` IS NULL OR `shot_aim` IN ('TopLeft', 'TopCenter', 'TopRight', 'MiddleLeft', 'MiddleCenter', 'MiddleRight', 'BottomLeft', 'BottomCenter', 'BottomRight')),
	CONSTRAINT "shot_aim_requires_on_target" CHECK(`shot_aim` IS NULL OR `shot_outcome` IN ('goal', 'saved')),
	CONSTRAINT "shot_zone_null_for_zoneless_situation" CHECK(`shot_situation` IS NULL OR `shot_situation` NOT IN ('sevenMeter', 'freeThrow', 'throwIn', 'emptyNet') OR `shot_zone` IS NULL),
	CONSTRAINT "substitution_player_in_id_required" CHECK(`event_type` != 'substitution' OR `substitution_player_in_id` IS NOT NULL),
	CONSTRAINT "substitution_player_in_id_null_for_other" CHECK(`event_type` = 'substitution' OR `substitution_player_in_id` IS NULL),
	CONSTRAINT "suspension_served_by_id_required" CHECK(`event_type` != 'twoMinuteSuspension' OR `suspension_served_by_id` IS NOT NULL),
	CONSTRAINT "suspension_served_by_id_null_for_other" CHECK(`event_type` = 'twoMinuteSuspension' OR `suspension_served_by_id` IS NULL),
	CONSTRAINT "suspension_end_reference_required" CHECK(`event_type` != 'twoMinuteSuspensionEnded' OR `suspension_ended_suspension_id` IS NOT NULL),
	CONSTRAINT "suspension_end_reference_null_for_other" CHECK(`event_type` = 'twoMinuteSuspensionEnded' OR `suspension_ended_suspension_id` IS NULL),
	CONSTRAINT "score_delta_required_for_score_events" CHECK(`event_type` NOT IN ('opponentGoal', 'scoreAdjustment') OR `score_delta` IN (1, -1)),
	CONSTRAINT "score_fields_null_for_non_score_events" CHECK(`event_type` IN ('opponentGoal', 'scoreAdjustment') OR (`score_delta` IS NULL AND `note` IS NULL)),
	CONSTRAINT "opponent_goal_invariants" CHECK(`event_type` != 'opponentGoal' OR (`team` = 'opponent' AND `score_delta` = 1))
);
--> statement-breakpoint
CREATE TABLE `game_lineups` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`game_id` integer NOT NULL,
	`half` text NOT NULL,
	`player_id` integer NOT NULL,
	CONSTRAINT `fk_game_lineups_user_id_game_id_games_user_id_id_fk` FOREIGN KEY (`user_id`,`game_id`) REFERENCES `games`(`user_id`,`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_game_lineups_user_id_player_id_team_players_user_id_id_fk` FOREIGN KEY (`user_id`,`player_id`) REFERENCES `team_players`(`user_id`,`id`),
	CONSTRAINT "game_lineups_half_check" CHECK(`half` IN ('firstHalf', 'secondHalf'))
);
--> statement-breakpoint
ALTER TABLE `game_players` ADD `is_goalkeeper` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `team_players` ADD `is_goalkeeper` integer DEFAULT false NOT NULL;--> statement-breakpoint
DROP INDEX `match_events_user_client`;--> statement-breakpoint
DROP INDEX `match_events_user_game`;--> statement-breakpoint
DROP INDEX `player_events_user_id_client_id_uq`;--> statement-breakpoint
DROP INDEX `player_events_user_id_ended_suspension_uq`;--> statement-breakpoint
DROP INDEX `player_events_user_id_player_id_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `game_events_user_id_client_id_uq` ON `game_events` (`user_id`,`client_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `game_events_user_id_ended_suspension_uq` ON `game_events` (`user_id`,`suspension_ended_suspension_id`);--> statement-breakpoint
CREATE INDEX `game_events_user_id_game_id_idx` ON `game_events` (`user_id`,`game_id`);--> statement-breakpoint
CREATE INDEX `game_events_user_id_player_id_idx` ON `game_events` (`user_id`,`player_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `game_lineups_user_game_half_player_uq` ON `game_lineups` (`user_id`,`game_id`,`half`,`player_id`);--> statement-breakpoint
CREATE INDEX `game_lineups_user_game_idx` ON `game_lineups` (`user_id`,`game_id`);--> statement-breakpoint
DROP TABLE `match_events`;--> statement-breakpoint
DROP TABLE `player_events`;