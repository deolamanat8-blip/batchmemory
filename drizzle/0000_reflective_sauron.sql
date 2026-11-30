CREATE TABLE `audit` (
	`id` text PRIMARY KEY NOT NULL,
	`incident_id` text,
	`actor_id` text NOT NULL,
	`actor_email` text NOT NULL,
	`role` text NOT NULL,
	`action` text NOT NULL,
	`details` text NOT NULL,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `batches` (
	`id` text PRIMARY KEY NOT NULL,
	`material` text NOT NULL,
	`code` text NOT NULL,
	`supplier` text NOT NULL,
	`aliases` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `incidents` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`batch_id` text NOT NULL,
	`observed_at` text NOT NULL,
	`data` text NOT NULL,
	`version` integer NOT NULL,
	`mutation_id` text NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `incidents_request_id_unique` ON `incidents` (`request_id`);--> statement-breakpoint
CREATE TABLE `machines` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `members` (
	`email` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `workspace` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL
);
