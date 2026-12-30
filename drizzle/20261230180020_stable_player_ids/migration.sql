CREATE UNIQUE INDEX `team_players_user_id_id_uq` ON `team_players` (`user_id`,`id`);--> statement-breakpoint
CREATE TABLE `game_players` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`game_id` integer NOT NULL,
	`team_player_id` integer,
	`team_player_client_id` text,
	`name` text NOT NULL,
	`number` integer NOT NULL,
	CONSTRAINT `fk_game_players_user_id_game_id_games_user_id_id_fk` FOREIGN KEY (`user_id`,`game_id`) REFERENCES `games`(`user_id`,`id`),
	CONSTRAINT `fk_game_players_user_id_team_player_id_team_players_user_id_id_fk` FOREIGN KEY (`user_id`,`team_player_id`) REFERENCES `team_players`(`user_id`,`id`)
);
--> statement-breakpoint
ALTER TABLE `player_events` ADD `player_id` integer;--> statement-breakpoint
ALTER TABLE `player_events` ADD `substitution_player_in_id` integer;--> statement-breakpoint
ALTER TABLE `player_events` ADD `suspension_served_by_id` integer;--> statement-breakpoint
ALTER TABLE `quick_sub_pairs` ADD `player_a_id` integer;--> statement-breakpoint
ALTER TABLE `quick_sub_pairs` ADD `player_b_id` integer;--> statement-breakpoint
ALTER TABLE `team_players` ADD `archived_at` text;--> statement-breakpoint
CREATE INDEX `game_players_user_id_game_id_idx` ON `game_players` (`user_id`,`game_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `game_players_user_id_game_id_team_player_id_uq` ON `game_players` (`user_id`,`game_id`,`team_player_id`);--> statement-breakpoint
CREATE INDEX `player_events_user_id_player_id_idx` ON `player_events` (`user_id`,`player_id`);