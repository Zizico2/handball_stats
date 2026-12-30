CREATE TABLE `voice_minutes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`minute` text NOT NULL,
	`requests` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `voice_minutes_user_id_uq` ON `voice_minutes` (`user_id`);