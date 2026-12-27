ALTER TABLE `samples` ADD `trim_end_frames` integer;--> statement-breakpoint
ALTER TABLE `samples` ADD `trim_start_frames` integer;--> statement-breakpoint
ALTER TABLE `samples` ADD `tune_cents` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `samples` ADD `tune_key` text;