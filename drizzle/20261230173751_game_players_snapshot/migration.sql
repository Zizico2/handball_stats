CREATE TABLE `game_players` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`game_id` integer NOT NULL,
	`team_player_client_id` text,
	`name` text NOT NULL,
	`number` integer NOT NULL,
	CONSTRAINT `fk_game_players_user_id_game_id_games_user_id_id_fk` FOREIGN KEY (`user_id`,`game_id`) REFERENCES `games`(`user_id`,`id`)
);
--> statement-breakpoint
CREATE INDEX `game_players_user_id_game_id_idx` ON `game_players` (`user_id`,`game_id`);