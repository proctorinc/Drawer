-- Puts back each judge's three criteria as they were (as in production), and Doodleton's
-- character.
DELETE FROM ai_criteria WHERE id = 'ai-sir-doodleton-clean-edges';
DELETE FROM ai_criteria WHERE id IN ('ai-grinch-spoiled', 'ai-professor-pickles-funny', 'ai-professor-pickles-clever', 'ai-professor-pickles-freestyle', 'ai-santa-good-deed', 'ai-santa-happy-ending', 'ai-santa-giving', 'ai-sir-doodleton-skill', 'ai-sir-doodleton-recognizability', 'ai-sir-doodleton-composition', 'ai-union-elves-credit', 'ai-union-elves-on-the-job', 'ai-union-elves-overtime');
INSERT INTO ai_criteria (id, personality_id, position, name, description, image_url) VALUES
	('ai-grinch-spoiled', 'ai-grinch', 2, 'spoiled', 'How thoroughly it ruins the prompt. He loves a spoiled surprise, so nail the prompt to really steam him.', '/reactions/gift.svg'),
	('ai-professor-pickles-funny', 'ai-professor-pickles', 0, 'funny bone', 'How hard it made you laugh: jokes, sight gags, ridiculous details.', '/reactions/cry-laugh.png'),
	('ai-professor-pickles-clever', 'ai-professor-pickles', 1, 'big brain', 'How clever the take on the prompt is: puns, wordplay, a twist nobody else would think of.', '/reactions/brain.png'),
	('ai-professor-pickles-freestyle', 'ai-professor-pickles', 2, 'freestyle', 'Creative freedom: wild ideas, bold choices, going somewhere unexpected with it.', '/reactions/rainbow.png'),
	('ai-santa-good-deed', 'ai-santa', 0, 'good deed', 'Someone in it is being kind: helping, sharing, fixing, rescuing or comforting. Who''s earned a spot on the nice list?', '/reactions/star.png'),
	('ai-santa-happy-ending', 'ai-santa', 1, 'happy ending', 'The trouble in the prompt works out: the problem is solved, and everyone is safe and smiling.', '/reactions/smile.png'),
	('ai-santa-giving', 'ai-santa', 2, 'gift of giving', 'Someone is giving or getting something: a present, a hug, a treat, a surprise. The joy of giving, not just the gifts.', '/reactions/gift.svg'),
	('ai-sir-doodleton-skill', 'ai-sir-doodleton', 0, 'skill', 'How well it''s drawn with one thick brush: clean, solid shapes, and detail finer than the brush itself, carved by layering colors or erasing back to the background.', '/reactions/palette.png'),
	('ai-sir-doodleton-recognizability', 'ai-sir-doodleton', 1, 'recognizability', 'How clearly it shows the prompt, hints and clever readings included. Would a friend get it at a glance?', '/reactions/bullseye.png'),
	('ai-sir-doodleton-composition', 'ai-sir-doodleton', 2, 'composition', 'How the canvas is used: a clear subject sized to fill it, everything placed so the scene reads, the background put to work, nothing cramped or stranded.', '/reactions/gem.png'),
	('ai-union-elves-credit', 'ai-union-elves', 0, 'credit where due', 'Whoever does the work is the star: the elf, reindeer, snowman or helper who made it happen, front and center. Santa can lounge in the back; Santa hogging the glory won''t do.', '/reactions/crown.png'),
	('ai-union-elves-on-the-job', 'ai-union-elves', 1, 'on the job', 'The work is happening right there: tools, ladders, wrapping paper, hard hats, clipboards, a job half done. Show how it got made, not just the finished magic.', '/reactions/muscle.png'),
	('ai-union-elves-overtime', 'ai-union-elves', 2, 'overtime', 'How hard everyone is grafting: tired eyes, sweat, coffee, a clock at 3am, a pile of work still to go. The more worn out the crew, the better.', '/reactions/melting.png');
UPDATE ai_criteria SET position = 0 WHERE id = 'ai-grinch-humbug';
UPDATE ai_criteria SET position = 1 WHERE id = 'ai-grinch-cave-art';
UPDATE ai_personalities SET system_prompt = replace(system_prompt,
	'You judge on the prompt, and two things only besides: tiny touches (little features drawn finer than the brush allows) and clean edges (solid, steady shapes, not a smudge out of place).',
	'You judge on three things only: skill (how well it is drawn), recognizability (whether it actually looks like the prompt) and composition (whether it is arranged on the canvas like a work of art, with intent, balance and not one wasted stroke, or merely abandoned there).')
	WHERE id = 'ai-sir-doodleton';
