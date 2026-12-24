-- Sequences A and B with a play order take over from per-step loop
-- conditions ('1:2' to '4:4'). See "Saved conditions" in
-- docs/developer/step-grid.md.
ALTER TABLE `kits` ADD `sequence_order` text DEFAULT 'A' NOT NULL;--> statement-breakpoint
ALTER TABLE `kits` ADD `sequence_was_approximated` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `kits` ADD `slice_steps_b` text;--> statement-breakpoint
ALTER TABLE `kits` ADD `step_pattern_b` text;--> statement-breakpoint
ALTER TABLE `kits` ADD `step_pattern_before_ab` text;--> statement-breakpoint
-- What each kit with conditions plays on loops 1 to 4, after which they
-- repeat. Anything that isn't a 4 x 16 grid is left alone.
CREATE TABLE `__kit_loops` AS
WITH `grids` AS (
  SELECT `name`,
    CASE WHEN json_valid(`step_pattern`) THEN `step_pattern` ELSE '[]' END AS `steps`,
    CASE WHEN json_valid(`trigger_conditions`) THEN `trigger_conditions` ELSE '[]' END AS `conditions`
  FROM `kits`
  WHERE `step_pattern` IS NOT NULL AND `trigger_conditions` LIKE '%:%'
),
`cells` AS (
  SELECT g.`name`, v.`key` AS `voice`, s.`key` AS `step`, s.`value` AS `velocity`,
    json_extract(g.`conditions`, '$[' || v.`key` || '][' || s.`key` || ']') AS `condition`
  FROM `grids` g,
    json_each(g.`steps`) v,
    json_each(CASE WHEN v.`type` = 'array' THEN v.`value` ELSE '[]' END) s
  WHERE json_type(g.`steps`) = 'array' AND json_type(g.`conditions`) = 'array'
),
`loops`(`loop`) AS (VALUES (1), (2), (3), (4)),
`rows` AS (
  SELECT c.`name`, l.`loop`, c.`voice`, count(*) AS `steps`,
    json_group_array(
      CASE
        WHEN c.`condition` IS NULL THEN c.`velocity`
        WHEN c.`condition` = '1:2' AND l.`loop` IN (1, 3) THEN c.`velocity`
        WHEN c.`condition` = '2:2' AND l.`loop` IN (2, 4) THEN c.`velocity`
        WHEN c.`condition` = l.`loop` || ':4' THEN c.`velocity`
        ELSE 0
      END ORDER BY c.`step`
    ) AS `row`
  FROM `cells` c, `loops` l
  GROUP BY c.`name`, l.`loop`, c.`voice`
),
`bars` AS (
  SELECT `name`, `loop`, json_group_array(json(`row`) ORDER BY `voice`) AS `bar`
  FROM `rows`
  GROUP BY `name`, `loop`
  HAVING count(*) = 4 AND min(`steps`) = 16 AND max(`steps`) = 16
)
SELECT `name`,
  max(CASE WHEN `loop` = 1 THEN `bar` END) AS `loop_1`,
  max(CASE WHEN `loop` = 2 THEN `bar` END) AS `loop_2`,
  max(CASE WHEN `loop` = 3 THEN `bar` END) AS `loop_3`,
  max(CASE WHEN `loop` = 4 THEN `bar` END) AS `loop_4`
FROM `bars`
GROUP BY `name`;--> statement-breakpoint
-- Conditions on steps that are off change nothing
DELETE FROM `__kit_loops`
WHERE `loop_1` = `loop_2` AND `loop_2` = `loop_3` AND `loop_3` = `loop_4`;--> statement-breakpoint
-- Two alternating bars and a different fourth bar convert exactly. One bar
-- that differs elsewhere moves to the end of the four. The rest keep loops
-- 1 and 4.
UPDATE `kits` SET
  `step_pattern_before_ab` = `kits`.`step_pattern`,
  `step_pattern` = CASE
    WHEN l.`loop_2` = l.`loop_3` AND l.`loop_3` = l.`loop_4` THEN l.`loop_2`
    ELSE l.`loop_1`
  END,
  `step_pattern_b` = CASE
    WHEN l.`loop_1` = l.`loop_3` AND l.`loop_2` = l.`loop_4` THEN l.`loop_2`
    WHEN l.`loop_2` = l.`loop_3` AND l.`loop_3` = l.`loop_4` THEN l.`loop_1`
    WHEN l.`loop_1` = l.`loop_3` AND l.`loop_3` = l.`loop_4` THEN l.`loop_2`
    WHEN l.`loop_1` = l.`loop_2` AND l.`loop_2` = l.`loop_4` THEN l.`loop_3`
    ELSE l.`loop_4`
  END,
  `sequence_order` = CASE
    WHEN l.`loop_1` = l.`loop_3` AND l.`loop_2` = l.`loop_4` THEN 'ABAB'
    ELSE 'AAAB'
  END,
  `sequence_was_approximated` = NOT (
    (l.`loop_1` = l.`loop_3` AND l.`loop_2` = l.`loop_4`)
    OR (l.`loop_1` = l.`loop_2` AND l.`loop_2` = l.`loop_3`)
  )
FROM `__kit_loops` l
WHERE `kits`.`name` = l.`name`;--> statement-breakpoint
DROP TABLE `__kit_loops`;
