CREATE TABLE `belts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`holder_count` integer NOT NULL,
	`sort_order` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `players` (
	`username` text PRIMARY KEY NOT NULL,
	`display_name` text NOT NULL,
	`region` text,
	`handicap_index_tenths` integer
);
--> statement-breakpoint
CREATE TABLE `reign_holders` (
	`reign_id` integer NOT NULL,
	`username` text NOT NULL,
	PRIMARY KEY(`reign_id`, `username`),
	FOREIGN KEY (`reign_id`) REFERENCES `reigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`username`) REFERENCES `players`(`username`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `reigns` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`belt_id` text NOT NULL,
	`started_at` text NOT NULL,
	`ended_at` text,
	`defenses` integer DEFAULT 0 NOT NULL,
	`won_how` text NOT NULL,
	`lost_how` text,
	FOREIGN KEY (`belt_id`) REFERENCES `belts`(`id`) ON UPDATE no action ON DELETE no action
);
