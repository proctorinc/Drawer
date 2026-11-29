-- The Grinch no longer asks anyone to ruin the prompt by drawing badly. On his days you pick a
-- side, and each side draws its own prompt in its own colors: Santa's is the day's usual, cheery
-- one; the Grinch's is a wicked, wrecked-Christmas take on it, in darker colors. Both are scored
-- the usual way, each on its own criteria.

-- The Grinch side's prompt, colors and pencils (same shapes as prompt, colors, pencils). NULL
-- grinch_prompt means the day has no sides.
ALTER TABLE daily_prompts ADD COLUMN grinch_prompt TEXT;
ALTER TABLE daily_prompts ADD COLUMN grinch_colors TEXT;
ALTER TABLE daily_prompts ADD COLUMN grinch_pencils TEXT;

UPDATE daily_prompts SET
    grinch_prompt = 'a christmas tree knocked over and wrecked',
    grinch_colors = '["#5E2B1A","#7FBF3F","#9A9A8E","#1C2A20"]',
    grinch_pencils = '[{"color":"#5E2B1A","size":20},{"color":"#7FBF3F","size":12},{"color":"#9A9A8E","size":12}]'
WHERE day = '2026-11-29';
UPDATE daily_prompts SET
    grinch_prompt = 'a christmas party after the plug got pulled',
    grinch_colors = '["#7FBF3F","#B0263A","#E8C547","#14181F"]'
WHERE day = '2026-12-06';
UPDATE daily_prompts SET
    grinch_prompt = 'a christmas feast snatched off the table',
    grinch_colors = '["#6B8E23","#7A2E5C","#C2A24C","#1F1A17"]'
WHERE day = '2026-12-13';
UPDATE daily_prompts SET
    grinch_prompt = 'carolers chased off by a snowball barrage',
    grinch_colors = '["#7FBF3F","#4A6FA5","#D9E4EC","#0F1A26"]'
WHERE day = '2026-12-20';
UPDATE daily_prompts SET
    grinch_prompt = 'a sleigh of presents tumbling off a cliff',
    grinch_colors = '["#7FBF3F","#8B1E1E","#C9A227","#101418"]'
WHERE day = '2026-12-24';

