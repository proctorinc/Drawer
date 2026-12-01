-- December gets some variety: most days mix pencil sizes (a few add a fine black fourth),
-- every two or three days keeps the usual three, and about two days a week hand out a
-- sticker that suits the prompt. Every day touched here had the usual pencils and no sticker.
-- Each pencil keeps its day's color in order; colors[3] stays the paper.

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 20),
	json_object('color', json_extract(colors, '$[1]'), 'size', 32),
	json_object('color', json_extract(colors, '$[2]'), 'size', 20),
	json_object('color', '#000000', 'size', 6)
) WHERE day = '2026-12-02' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 12),
	json_object('color', json_extract(colors, '$[1]'), 'size', 20),
	json_object('color', json_extract(colors, '$[2]'), 'size', 6)
) WHERE day = '2026-12-04' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 32),
	json_object('color', json_extract(colors, '$[1]'), 'size', 20),
	json_object('color', json_extract(colors, '$[2]'), 'size', 20)
) WHERE day = '2026-12-05' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 6),
	json_object('color', json_extract(colors, '$[1]'), 'size', 20),
	json_object('color', json_extract(colors, '$[2]'), 'size', 20)
) WHERE day = '2026-12-07' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 6),
	json_object('color', json_extract(colors, '$[1]'), 'size', 6),
	json_object('color', json_extract(colors, '$[2]'), 'size', 20)
) WHERE day = '2026-12-08' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 20),
	json_object('color', json_extract(colors, '$[1]'), 'size', 12),
	json_object('color', json_extract(colors, '$[2]'), 'size', 20),
	json_object('color', '#000000', 'size', 6)
) WHERE day = '2026-12-10' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 12),
	json_object('color', json_extract(colors, '$[1]'), 'size', 20),
	json_object('color', json_extract(colors, '$[2]'), 'size', 12)
) WHERE day = '2026-12-11' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 32),
	json_object('color', json_extract(colors, '$[1]'), 'size', 20),
	json_object('color', json_extract(colors, '$[2]'), 'size', 20)
) WHERE day = '2026-12-13' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 32),
	json_object('color', json_extract(colors, '$[1]'), 'size', 20),
	json_object('color', json_extract(colors, '$[2]'), 'size', 20)
) WHERE day = '2026-12-14' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 20),
	json_object('color', json_extract(colors, '$[1]'), 'size', 32),
	json_object('color', json_extract(colors, '$[2]'), 'size', 32),
	json_object('color', '#000000', 'size', 6)
) WHERE day = '2026-12-16' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 20),
	json_object('color', json_extract(colors, '$[1]'), 'size', 20),
	json_object('color', json_extract(colors, '$[2]'), 'size', 12)
) WHERE day = '2026-12-18' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 6),
	json_object('color', json_extract(colors, '$[1]'), 'size', 20),
	json_object('color', json_extract(colors, '$[2]'), 'size', 12)
) WHERE day = '2026-12-20' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 32),
	json_object('color', json_extract(colors, '$[1]'), 'size', 20),
	json_object('color', json_extract(colors, '$[2]'), 'size', 20)
) WHERE day = '2026-12-21' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 20),
	json_object('color', json_extract(colors, '$[1]'), 'size', 20),
	json_object('color', json_extract(colors, '$[2]'), 'size', 6)
) WHERE day = '2026-12-23' AND pencils IS NULL;

UPDATE daily_prompts SET pencils = json_array(
	json_object('color', json_extract(colors, '$[0]'), 'size', 6),
	json_object('color', json_extract(colors, '$[1]'), 'size', 6),
	json_object('color', json_extract(colors, '$[2]'), 'size', 20)
) WHERE day = '2026-12-24' AND pencils IS NULL;

-- Stickers, picked for what each prompt asks for
-- delivering a present that's way too big: the courier's strained "oof!" sells the size
INSERT INTO prompt_stickers (day, kind, size, max_chars) VALUES ('2026-12-08', 'bubble', 40, 10);
-- a candy cane in love: googly eyes give it a face to swoon with
INSERT INTO prompt_stickers (day, kind, size, max_chars) VALUES ('2026-12-10', 'googly-eyes', 24, 0);
-- a nutcracker at the gym: bulging eyes mid-lift
INSERT INTO prompt_stickers (day, kind, size, max_chars) VALUES ('2026-12-14', 'googly-eyes', 22, 0);
-- rescuing someone trapped in a snow globe: a "HELP!" shows who's trapped
INSERT INTO prompt_stickers (day, kind, size, max_chars) VALUES ('2026-12-16', 'bubble', 38, 8);
-- santa checking his list twice: lets him read a name off the list
INSERT INTO prompt_stickers (day, kind, size, max_chars) VALUES ('2026-12-21', 'bubble', 45, 16);
-- stockings by the fireplace: eyes turn the stockings into characters
INSERT INTO prompt_stickers (day, kind, size, max_chars) VALUES ('2026-12-22', 'googly-eyes', 26, 0);
