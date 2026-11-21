CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` text NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`detail` text
);
--> statement-breakpoint
CREATE TABLE `challenge_players` (
	`challenge_id` integer NOT NULL,
	`username` text NOT NULL,
	`side` integer NOT NULL,
	PRIMARY KEY(`challenge_id`, `username`),
	FOREIGN KEY (`challenge_id`) REFERENCES `challenges`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`username`) REFERENCES `players`(`username`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `challenges` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`discourse_url` text NOT NULL,
	`posted_at` text NOT NULL,
	`format` text NOT NULL,
	`belt_id` text,
	`status` text DEFAULT 'open' NOT NULL,
	`responded_at` text,
	`forced` integer DEFAULT false NOT NULL,
	`deadline_at` text,
	`created_by` text NOT NULL,
	FOREIGN KEY (`belt_id`) REFERENCES `belts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `players`(`username`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `challenges_discourse_url` ON `challenges` (`discourse_url`);--> statement-breakpoint
CREATE TABLE `match_players` (
	`match_id` integer NOT NULL,
	`username` text NOT NULL,
	`side` integer NOT NULL,
	`confirmed_at` text,
	PRIMARY KEY(`match_id`, `username`),
	FOREIGN KEY (`match_id`) REFERENCES `matches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`username`) REFERENCES `players`(`username`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `matches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`challenge_id` integer,
	`format` text NOT NULL,
	`belt_id` text,
	`course` text,
	`played_at` text NOT NULL,
	`result` text NOT NULL,
	`margin` text,
	`forfeit` text,
	`scorecard_path` text,
	`reported_by` text NOT NULL,
	`reported_at` text NOT NULL,
	`confirmed_at` text,
	`force_confirmed_by` text,
	`voided_at` text,
	`voided_by` text,
	`void_reason` text,
	FOREIGN KEY (`challenge_id`) REFERENCES `challenges`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`belt_id`) REFERENCES `belts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reported_by`) REFERENCES `players`(`username`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `rank_snapshots` (
	`taken_at` text NOT NULL,
	`username` text NOT NULL,
	`rank` integer NOT NULL,
	PRIMARY KEY(`taken_at`, `username`),
	FOREIGN KEY (`username`) REFERENCES `players`(`username`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `vacate_players` (
	`vacate_id` integer NOT NULL,
	`username` text NOT NULL,
	PRIMARY KEY(`vacate_id`, `username`),
	FOREIGN KEY (`vacate_id`) REFERENCES `vacates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`username`) REFERENCES `players`(`username`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `vacates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` text NOT NULL,
	`belt_id` text NOT NULL,
	`reason` text,
	FOREIGN KEY (`belt_id`) REFERENCES `belts`(`id`) ON UPDATE no action ON DELETE no action
);
