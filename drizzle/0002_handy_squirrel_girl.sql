ALTER TABLE `raw_messages` ADD `is_starred` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `raw_messages_starred_idx` ON `raw_messages` (`is_starred`,`received_at`);