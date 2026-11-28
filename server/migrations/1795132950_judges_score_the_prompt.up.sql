-- Every judge now scores the prompt as its own criterion (in code), so each keeps two
-- criteria of its own, made concrete things to draw. Santa is the kindest judge, Sir
-- Doodleton the strictest.
UPDATE ai_personalities SET score_floor = 5 WHERE id = 'ai-santa';
UPDATE ai_personalities SET score_floor = 3 WHERE id IN ('ai-professor-pickles', 'ai-union-elves');
UPDATE ai_personalities SET score_floor = 2 WHERE id = 'ai-sir-doodleton';

-- The prompt criterion replaces Doodleton's recognizability and the Grinch's spoiled; the
-- rest fold into two each.
DELETE FROM ai_criteria WHERE id IN (
	'ai-sir-doodleton-recognizability', 'ai-sir-doodleton-composition',
	'ai-professor-pickles-freestyle', 'ai-santa-giving',
	'ai-union-elves-overtime', 'ai-grinch-spoiled'
);

UPDATE ai_criteria SET position = 0, name = 'tiny touches', image_url = '/reactions/eyes.png',
	description = 'Little features drawn thinner than the brush: pupils in the eyes, fingers, whiskers, buttons, a shine on a nose. Erase thin lines back out, or paint one color over the edge of another.'
	WHERE id = 'ai-sir-doodleton-skill';
INSERT INTO ai_criteria (id, personality_id, position, name, description, image_url) VALUES
	('ai-sir-doodleton-clean-edges', 'ai-sir-doodleton', 1, 'clean edges',
	 'Shapes filled in solid, with smooth, steady edges that don''t smudge into each other. Go slow, and undo any wobble.',
	 '/reactions/gem.png');

UPDATE ai_criteria SET position = 0, name = 'make me laugh',
	description = 'Put a joke in it: a silly face, a sight gag, a ridiculous little detail tucked in a corner.'
	WHERE id = 'ai-professor-pickles-funny';
UPDATE ai_criteria SET position = 1, name = 'wild idea',
	description = 'Take the prompt somewhere nobody else will: a pun, a twist, a surprising way to show it.'
	WHERE id = 'ai-professor-pickles-clever';

UPDATE ai_criteria SET position = 0, name = 'good deed',
	description = 'Show someone being kind: helping, sharing, rescuing, or giving a present, a hug or a treat.'
	WHERE id = 'ai-santa-good-deed';
UPDATE ai_criteria SET position = 1, name = 'happy ending',
	description = 'Make it end well: the trouble is fixed, and everyone in it is safe and smiling.'
	WHERE id = 'ai-santa-happy-ending';

UPDATE ai_criteria SET position = 0, name = 'credit where due',
	description = 'Put the worker front and center: the elf, reindeer or snowman doing the job is the star, not Santa.'
	WHERE id = 'ai-union-elves-credit';
UPDATE ai_criteria SET position = 1, name = 'hard at work',
	description = 'Show the job being done: tools, ladders, wrapping paper, sweat, coffee, a pile of work still to go.'
	WHERE id = 'ai-union-elves-on-the-job';

UPDATE ai_criteria SET position = 0 WHERE id = 'ai-grinch-humbug';
UPDATE ai_criteria SET position = 1 WHERE id = 'ai-grinch-cave-art';

-- Doodleton's character named his old three criteria
UPDATE ai_personalities SET system_prompt = replace(system_prompt,
	'You judge on three things only: skill (how well it is drawn), recognizability (whether it actually looks like the prompt) and composition (whether it is arranged on the canvas like a work of art, with intent, balance and not one wasted stroke, or merely abandoned there).',
	'You judge on the prompt, and two things only besides: tiny touches (little features drawn finer than the brush allows) and clean edges (solid, steady shapes, not a smudge out of place).')
	WHERE id = 'ai-sir-doodleton';
