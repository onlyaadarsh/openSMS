CREATE TABLE `accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`bank_name` text NOT NULL,
	`last4_digits` text NOT NULL,
	`type` text DEFAULT 'bank' NOT NULL,
	`current_balance` real,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `accounts_bank_last4_idx` ON `accounts` (`bank_name`,`last4_digits`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`icon` text NOT NULL,
	`color` text NOT NULL,
	`monthly_budget` real DEFAULT 0 NOT NULL,
	`is_default` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_name_unique` ON `categories` (`name`);--> statement-breakpoint
CREATE TABLE `merchant_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keyword` text NOT NULL,
	`category_id` integer NOT NULL,
	`is_custom` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `merchant_rules_keyword_unique` ON `merchant_rules` (`keyword`);--> statement-breakpoint
CREATE TABLE `raw_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`sender` text NOT NULL,
	`body` text NOT NULL,
	`received_at` integer NOT NULL,
	`bucket` text NOT NULL,
	`is_parsed` integer DEFAULT false NOT NULL,
	`otp_code` text,
	`bill_amount` real,
	`bill_due_date` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`fingerprint` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `raw_messages_fingerprint_unique` ON `raw_messages` (`fingerprint`);--> statement-breakpoint
CREATE INDEX `raw_messages_bucket_received_idx` ON `raw_messages` (`bucket`,`received_at`);--> statement-breakpoint
CREATE INDEX `raw_messages_received_idx` ON `raw_messages` (`received_at`);--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`amount` real NOT NULL,
	`currency` text DEFAULT 'INR' NOT NULL,
	`type` text NOT NULL,
	`merchant` text NOT NULL,
	`category_id` integer,
	`account_id` integer,
	`payment_method` text DEFAULT 'Unknown' NOT NULL,
	`reference_id` text,
	`timestamp` integer NOT NULL,
	`is_excluded` integer DEFAULT false NOT NULL,
	`notes` text,
	`raw_message_id` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`raw_message_id`) REFERENCES `raw_messages`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `transactions_timestamp_idx` ON `transactions` (`timestamp`);--> statement-breakpoint
CREATE INDEX `transactions_category_idx` ON `transactions` (`category_id`);--> statement-breakpoint
CREATE INDEX `transactions_account_idx` ON `transactions` (`account_id`);--> statement-breakpoint
CREATE INDEX `transactions_ref_idx` ON `transactions` (`reference_id`);