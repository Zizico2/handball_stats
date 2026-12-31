PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_player_events` (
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
	CONSTRAINT "shot_goal_required_for_shot" CHECK(`event_type` != 'shot' OR `shot_goal` IS NOT NULL),
	CONSTRAINT "shot_direction_required_for_shot" CHECK(`event_type` != 'shot' OR `shot_direction` IS NOT NULL),
	CONSTRAINT "shot_fields_null_for_non_shot" CHECK(`event_type` = 'shot' OR (`shot_goal` IS NULL AND `shot_direction` IS NULL AND `shot_aim` IS NULL AND `shot_position` IS NULL)),
	CONSTRAINT "shot_direction_valid" CHECK(`shot_direction` IS NULL OR `shot_direction` IN ('OnTarget', 'OffTarget', 'Blocked', 'Post')),
	CONSTRAINT "shot_position_valid" CHECK(`shot_position` IS NULL OR `shot_position` IN ('9m+', '6m+', 'penetration', 'rightWing', 'leftWing', 'pivot', 'other')),
	CONSTRAINT "shot_aim_valid" CHECK(`shot_aim` IS NULL OR `shot_aim` IN ('TopLeft', 'TopCenter', 'TopRight', 'MiddleLeft', 'MiddleCenter', 'MiddleRight', 'BottomLeft', 'BottomCenter', 'BottomRight')),
	CONSTRAINT "shot_goal_must_be_on_target" CHECK(`shot_goal` != 1 OR `shot_direction` = 'OnTarget'),
	CONSTRAINT "shot_aim_requires_on_target" CHECK(`shot_aim` IS NULL OR `shot_direction` = 'OnTarget'),
	CONSTRAINT "substitution_player_in_id_required" CHECK(`event_type` != 'substitution' OR `substitution_player_in_id` IS NOT NULL),
	CONSTRAINT "suspension_served_by_id_required" CHECK(`event_type` != 'twoMinuteSuspension' OR `suspension_served_by_id` IS NOT NULL),
	CONSTRAINT "suspension_end_reference_required" CHECK(`event_type` != 'twoMinuteSuspensionEnded' OR `suspension_ended_suspension_id` IS NOT NULL)
);
--> statement-breakpoint
INSERT INTO `__new_player_events`(`id`, `user_id`, `client_id`, `player_id`, `game_id`, `ellapsed_seconds`, `event_type`, `event_group`, `half`, `shot_goal`, `shot_direction`, `shot_aim`, `shot_position`, `substitution_player_in_id`, `suspension_served_by_id`, `suspension_ended_suspension_id`) SELECT `id`, `user_id`, `client_id`, `player_id`, `game_id`, `ellapsed_seconds`, `event_type`, `event_group`, `half`, `shot_goal`, `shot_direction`, `shot_aim`, `shot_position`, `substitution_player_in_id`, `suspension_served_by_id`, `suspension_ended_suspension_id` FROM `player_events`;--> statement-breakpoint
DROP TABLE `player_events`;--> statement-breakpoint
ALTER TABLE `__new_player_events` RENAME TO `player_events`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `player_events_user_id_client_id_uq` ON `player_events` (`user_id`,`client_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `player_events_user_id_ended_suspension_uq` ON `player_events` (`user_id`,`suspension_ended_suspension_id`);--> statement-breakpoint
CREATE INDEX `player_events_user_id_player_id_idx` ON `player_events` (`user_id`,`player_id`);