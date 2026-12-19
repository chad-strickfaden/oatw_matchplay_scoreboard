ALTER TABLE `players` ADD `status` text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE `players` ADD `signed_up_at` text;--> statement-breakpoint
ALTER TABLE `players` ADD `paid_note` text;