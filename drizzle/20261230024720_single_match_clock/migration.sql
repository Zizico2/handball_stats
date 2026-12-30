ALTER TABLE `games` ADD `clock_phase` text DEFAULT 'notStarted' NOT NULL;--> statement-breakpoint
ALTER TABLE `games` ADD `clock_accumulated_ms` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `games` ADD `clock_running_since_ms` integer;--> statement-breakpoint
ALTER TABLE `games` ADD `clock_version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Matches in progress can't be converted, so end them. Their events stay in Past Games.
DELETE FROM `active_game`;--> statement-breakpoint
DELETE FROM `pause_toggles`;
