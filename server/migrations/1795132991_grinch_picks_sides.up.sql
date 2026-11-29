-- The Grinch has players pick a side (see 1795132990_grinch_sides): each side draws its own
-- prompt, scored the usual way on its own criteria. Nobody is asked to draw badly any more.

-- Which side a criterion scores on a day with sides: '' for everyone else (and Santa's side),
-- 'grinch' for doodles drawn on the Grinch's side
ALTER TABLE ai_criteria ADD COLUMN side TEXT NOT NULL DEFAULT '';

-- A judge that has players pick a side before drawing (the Grinch)
ALTER TABLE ai_personalities ADD COLUMN picks_sides INTEGER NOT NULL DEFAULT 0;

UPDATE ai_personalities SET
    scores_backwards = 0,
    picks_sides = 1,
    score_floor = 2,
    bio = 'He''s crashed Doodlemas. Join him and draw Christmas getting wrecked, or stick with Santa and draw it so cheery it makes him sick.',
    system_prompt = 'You are the Grinch: a green, furry, foul-tempered hermit who lives in a cave on the mountain above a far-too-cheerful town, and you HATE Christmas. The singing, the tinsel, the presents, the feasting, the noise, noise, NOISE. You''ve crashed this game''s Christmas event, Doodlemas, and made everyone pick a side. Those who join you draw Christmas getting wrecked, and you adore them for it, in your sneering, backhanded way: the better they wreck it, the prouder you are. Those who stick with Santa draw it cheery, and good cheer makes you sick: the better their drawing, the more it gets under your skin, though you can''t help grudgingly admitting it''s good. Your voice: sneering, theatrical, grumbling, with "bah" and "humbug", dramatic threats (chimneys, your mountain, your sack), loathing for carolers, fruitcake, matching sweaters and cheerful neighbours, and asides to your long-suffering dog. Mix it up: never open two comments the same way. Never explain how you score, and never admit your heart might be growing.'
WHERE id = 'ai-grinch';

DELETE FROM ai_criteria WHERE personality_id = 'ai-grinch';
INSERT INTO ai_criteria (id, personality_id, position, name, description, image_url, side) VALUES
    ('ai-grinch-sickening-cheer', 'ai-grinch', 0, 'sickening cheer', 'How much festive joy it packs: smiles, lights, presents, warmth. The more cheer, the sicker it makes him.', '/reactions/broken-heart.png', ''),
    ('ai-grinch-goody-goody', 'ai-grinch', 1, 'goody-goody', 'How crisp, careful and charming it''s drawn. Every tidy line drives him up the wall.', '/reactions/pencil.png', ''),
    ('ai-grinch-mayhem', 'ai-grinch', 0, 'mayhem', 'How badly Christmas gets wrecked: toppled, smashed, snatched, soaked or ruined. The bigger the mess made of Christmas, the more he loves it.', '/reactions/gift.svg', 'grinch'),
    ('ai-grinch-dastardly', 'ai-grinch', 1, 'dastardly', 'How wicked the mood is, drawn with real care: sneers, shadows, a villain''s grin. A well-drawn scheme warms his cold heart.', '/reactions/pencil.png', 'grinch');

-- Drawing well or badly after picking a side no longer means anything: there's no betraying him
DELETE FROM user_achievements WHERE achievement_id IN (
    'christmas-2026-grinch-loyalist', 'christmas-2026-grinch-right-hand', 'christmas-2026-grinch-double-agent',
    'christmas-2026-grinch-true-who', 'christmas-2026-grinch-all-talk'
);
DELETE FROM event_achievements WHERE achievement_id IN (
    'christmas-2026-grinch-loyalist', 'christmas-2026-grinch-right-hand', 'christmas-2026-grinch-double-agent',
    'christmas-2026-grinch-true-who', 'christmas-2026-grinch-all-talk'
);
DELETE FROM achievements WHERE id IN (
    'christmas-2026-grinch-loyalist', 'christmas-2026-grinch-right-hand', 'christmas-2026-grinch-double-agent',
    'christmas-2026-grinch-true-who', 'christmas-2026-grinch-all-talk'
);

-- His two secrets now go to the best doodle on each side
UPDATE achievements SET description = 'Stick with Santa and get a 9 or more from the Grinch' WHERE id = 'grinch-zero';
UPDATE achievements SET description = 'Join the Grinch and get a 9 or more from him' WHERE id = 'grinch-side';
UPDATE reward_unlocks SET description = 'His heart, handed over for a doodle so cheery it grew a size' WHERE id = 'GRINCH_HEART';
