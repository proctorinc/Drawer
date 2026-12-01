-- Late Edition's puzzles lose their AI emoji. Whether the AI has written a puzzle's details
-- was told by its emoji; now it's described (see internal/crossword/details.go).
-- Run after the deploy that stops reading emoji has landed: older code selects it.
ALTER TABLE crossword_puzzles ADD COLUMN described INTEGER NOT NULL DEFAULT 0;
UPDATE crossword_puzzles SET described = 1 WHERE emoji != '';
ALTER TABLE crossword_puzzles DROP COLUMN emoji;
