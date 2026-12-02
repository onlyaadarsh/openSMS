ALTER TABLE `transactions` ADD `self_transfer_status` text DEFAULT 'none' NOT NULL;--> statement-breakpoint
CREATE INDEX `transactions_self_transfer_idx` ON `transactions` (`self_transfer_status`);