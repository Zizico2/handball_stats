-- Breaking schema change:
-- 1. Drop retired pause_toggles table and unused legacy game clock columns.
-- 2. Store stable player IDs (FK -> team_players) instead of shirt numbers.
-- 3. Clear pre-migration games, events, and quick-sub pairs that have no player_id mapping.
DROP INDEX `pause_toggles_client_id_uq`;--> statement-breakpoint
DROP TABLE `pause_toggles`;--> statement-breakpoint
DELETE FROM `active_game`;--> statement-breakpoint
DELETE FROM `player_events`;--> statement-breakpoint
DELETE FROM `quick_sub_pairs`;--> statement-breakpoint
DELETE FROM `games`;--> statement-breakpoint
ALTER TABLE `games` DROP COLUMN `first_half_started_at_ms`;--> statement-breakpoint
ALTER TABLE `games` DROP COLUMN `halftime_started_at_ms`;--> statement-breakpoint
ALTER TABLE `games` DROP COLUMN `second_half_started_at_ms`;--> statement-breakpoint
CREATE UNIQUE INDEX `team_players_user_id_id_uq` ON `team_players` (`user_id`,`id`);--> statement-breakpoint
ALTER TABLE `team_players` ADD `archived_at` text;--> statement-breakpoint
CREATE TABLE `game_players` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`game_id` integer NOT NULL,
	`team_player_id` integer NOT NULL,
	`name` text NOT NULL,
	`number` integer NOT NULL,
	CONSTRAINT `fk_game_players_user_id_game_id_games_user_id_id_fk` FOREIGN KEY (`user_id`,`game_id`) REFERENCES `games`(`user_id`,`id`),
	CONSTRAINT `fk_game_players_user_id_team_player_id_team_players_user_id_id_fk` FOREIGN KEY (`user_id`,`team_player_id`) REFERENCES `team_players`(`user_id`,`id`)
);
--> statement-breakpoint
DROP TABLE `player_events`;--> statement-breakpoint
CREATE TABLE `player_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`client_id` text NOT NULL,
	`player_id` integer NOT NULL,
	`game_id` integer NOT NULL,
	`ellapsed_seconds` integer NOT NULL,
	`event_type` text NOT NULL,
	`event_group` text NOT NULL,
	`half` text NOT NULL,
	`shot_goal` integer,
	`shot_direction` text,
	`shot_aim` text,
	`shot_position` text,
	`substitution_player_in_id` integer,
	`suspension_served_by_id` integer,
	`suspension_ended_suspension_id` text,
	CONSTRAINT `fk_player_events_user_id_game_id_games_user_id_id_fk` FOREIGN KEY (`user_id`,`game_id`) REFERENCES `games`(`user_id`,`id`),
	CONSTRAINT `fk_player_events_user_id_player_id_team_players_user_id_id_fk` FOREIGN KEY (`user_id`,`player_id`) REFERENCES `team_players`(`user_id`,`id`),
	CONSTRAINT `fk_player_events_user_id_substitution_player_in_id_team_players_user_id_id_fk` FOREIGN KEY (`user_id`,`substitution_player_in_id`) REFERENCES `team_players`(`user_id`,`id`),
	CONSTRAINT `fk_player_events_user_id_suspension_served_by_id_team_players_user_id_id_fk` FOREIGN KEY (`user_id`,`suspension_served_by_id`) REFERENCES `team_players`(`user_id`,`id`),
	CONSTRAINT "player_events_half_check" CHECK(`half` IN ('firstHalf', 'secondHalf')),
	CONSTRAINT "shot_direction_required_for_shot" CHECK(`event_type` != 'shot' OR `shot_direction` IS NOT NULL),
	CONSTRAINT "shot_position_required_for_shot" CHECK(`event_type` != 'shot' OR `shot_position` IS NOT NULL),
	CONSTRAINT "substitution_player_in_id_required" CHECK(`event_type` != 'substitution' OR `substitution_player_in_id` IS NOT NULL),
	CONSTRAINT "suspension_served_by_id_required" CHECK(`event_type` != 'twoMinuteSuspension' OR `suspension_served_by_id` IS NOT NULL),
	CONSTRAINT "suspension_end_reference_required" CHECK(`event_type` != 'twoMinuteSuspensionEnded' OR `suspension_ended_suspension_id` IS NOT NULL)
);
--> statement-breakpoint
DROP TABLE `quick_sub_pairs`;--> statement-breakpoint
CREATE TABLE `quick_sub_pairs` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`client_id` text NOT NULL,
	`team_id` integer NOT NULL,
	`player_a_id` integer NOT NULL,
	`player_b_id` integer NOT NULL,
	CONSTRAINT `fk_quick_sub_pairs_user_id_team_id_teams_user_id_id_fk` FOREIGN KEY (`user_id`,`team_id`) REFERENCES `teams`(`user_id`,`id`),
	CONSTRAINT `fk_quick_sub_pairs_user_id_player_a_id_team_players_user_id_id_fk` FOREIGN KEY (`user_id`,`player_a_id`) REFERENCES `team_players`(`user_id`,`id`),
	CONSTRAINT `fk_quick_sub_pairs_user_id_player_b_id_team_players_user_id_id_fk` FOREIGN KEY (`user_id`,`player_b_id`) REFERENCES `team_players`(`user_id`,`id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_events_user_id_client_id_uq` ON `player_events` (`user_id`,`client_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `player_events_user_id_ended_suspension_uq` ON `player_events` (`user_id`,`suspension_ended_suspension_id`);--> statement-breakpoint
CREATE INDEX `player_events_user_id_player_id_idx` ON `player_events` (`user_id`,`player_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `quick_sub_pairs_user_id_client_id_uq` ON `quick_sub_pairs` (`user_id`,`client_id`);--> statement-breakpoint
CREATE INDEX `game_players_user_id_game_id_idx` ON `game_players` (`user_id`,`game_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `game_players_user_id_game_id_team_player_id_uq` ON `game_players` (`user_id`,`game_id`,`team_player_id`);
