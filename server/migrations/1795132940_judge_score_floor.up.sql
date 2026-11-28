-- How kind each AI judge is: the lowest score a real attempt gets from them. Scores in
-- between stretch up to fit (in code), so a 10 stays as rare.
ALTER TABLE ai_personalities ADD COLUMN score_floor REAL NOT NULL DEFAULT 1;
