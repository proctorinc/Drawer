-- Paths fold a whole run of achievements into one card, so streaks and levels were down to
-- one card a tab. They join drawing, the everyday stuff.
UPDATE achievements SET category = 'drawing' WHERE category IN ('streaks', 'levels');

-- The events tab splits up by event, named by the start of the path ("christmas-2026:...").
-- The Grinch only judges during Doodlemas, so his secrets go with its stickers; Thanksgiving
-- has no event of its own, but its sticker is just as seasonal.
UPDATE achievements SET category = 'events', path = 'christmas-2026:' || lower(achievement_field)
WHERE id IN ('grinch-zero', 'grinch-side');
UPDATE achievements SET category = 'events', path = 'thanksgiving:thanksgiving_total'
WHERE id = 'thanksgiving-doodle';
