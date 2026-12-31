CREATE TABLE `match_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`client_id` text NOT NULL,
	`game_id` integer NOT NULL,
	`half` text NOT NULL,
	`ellapsed_seconds` integer NOT NULL,
	`event_type` text NOT NULL,
	`team` text NOT NULL,
	`score_delta` integer NOT NULL,
	`note` text,
	CONSTRAINT `fk_match_events_user_id_game_id_games_user_id_id_fk` FOREIGN KEY (`user_id`,`game_id`) REFERENCES `games`(`user_id`,`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `games` ADD `opponent_name` text DEFAULT 'Opponent' NOT NULL;--> statement-breakpoint
ALTER TABLE `games` ADD `is_home` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `games` ADD `half_duration_minutes` integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE `games` ADD `match_mode` text DEFAULT 'match' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `match_events_user_client` ON `match_events` (`user_id`,`client_id`);--> statement-breakpoint
CREATE INDEX `match_events_user_game` ON `match_events` (`user_id`,`game_id`);