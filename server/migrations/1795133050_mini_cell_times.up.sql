-- When each square's answer went in for good on a solve: a JSON array, a number of seconds
-- on the clock per cell, null for black squares. NULL for solves from before it was kept.
-- Averaged across every player into a heatmap of the squares people were slowest to get
-- (see internal/crossword/heatmap.go).
ALTER TABLE crossword_solves ADD COLUMN cell_times TEXT;
