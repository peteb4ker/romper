-- What the last write put in each file on the card, so the next write can
-- leave unchanged files alone without reading them. Empty until then: the
-- first write after this compares every file with the card once more.
CREATE TABLE `card_files` (
	`card_mtime_ms` integer NOT NULL,
	`card_path` text PRIMARY KEY NOT NULL,
	`card_size` integer NOT NULL,
	`recipe` text NOT NULL,
	`source_mtime_ms` integer NOT NULL,
	`source_path` text NOT NULL,
	`source_size` integer NOT NULL
);
