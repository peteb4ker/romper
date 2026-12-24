-- Swing per kit (50 = straight). And steps get a strength: soft 40, normal
-- 84 or hard 127. Until now the sequencer saved every step it turned on as
-- 127, so those become normal steps rather than all accents.
ALTER TABLE `kits` ADD `swing` integer DEFAULT 50 NOT NULL;--> statement-breakpoint
UPDATE `kits` SET `step_pattern` = replace(`step_pattern`, '127', '84') WHERE `step_pattern` LIKE '%127%';
