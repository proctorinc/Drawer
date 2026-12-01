ALTER TABLE crossword_puzzles ADD COLUMN emoji TEXT NOT NULL DEFAULT '';
ALTER TABLE crossword_puzzles DROP COLUMN described;
