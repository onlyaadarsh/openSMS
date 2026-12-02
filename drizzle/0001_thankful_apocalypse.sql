ALTER TABLE `raw_messages` ADD `thread_address` text;--> statement-breakpoint
ALTER TABLE `raw_messages` ADD `direction` text DEFAULT 'inbound' NOT NULL;--> statement-breakpoint
ALTER TABLE `raw_messages` ADD `delivery_status` text DEFAULT 'received' NOT NULL;--> statement-breakpoint
ALTER TABLE `raw_messages` ADD `media_uri` text;--> statement-breakpoint
ALTER TABLE `raw_messages` ADD `media_mime_type` text;--> statement-breakpoint
ALTER TABLE `raw_messages` ADD `is_read` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `raw_messages` ADD `system_sms_id` text;--> statement-breakpoint
CREATE INDEX `raw_messages_thread_idx` ON `raw_messages` (`thread_address`,`received_at`);