CREATE TABLE `voice_usage` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`user_id` text NOT NULL,
	`day` text NOT NULL,
	`requests` integer NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX `voice_usage_user_id_uq` ON `voice_usage` (`user_id`);
