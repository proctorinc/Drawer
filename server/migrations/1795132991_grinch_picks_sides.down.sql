-- The Grinch's old backwards scoring, criteria and retired achievements come back from
-- re-running their own migrations, not from here.
UPDATE ai_personalities SET scores_backwards = 1, score_floor = 1 WHERE id = 'ai-grinch';
DELETE FROM ai_criteria WHERE personality_id = 'ai-grinch';
ALTER TABLE ai_personalities DROP COLUMN picks_sides;
ALTER TABLE ai_criteria DROP COLUMN side;
