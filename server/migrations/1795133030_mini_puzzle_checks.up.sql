-- Late Edition gives each solve three puzzle checks and no other help. checks: JSON array of
-- the seconds on the clock when each was used, in order; '[]' for a perfect solve.
-- assisted now only marks solves from before this, when checks and reveals were unlimited.
ALTER TABLE crossword_solves ADD COLUMN checks TEXT NOT NULL DEFAULT '[]';
