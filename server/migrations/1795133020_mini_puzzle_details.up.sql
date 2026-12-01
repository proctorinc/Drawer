-- Late Edition tells its puzzles apart by details the AI writes from each one's clues and
-- answers (puzzles come without titles): a headline, the theme if it has one, and an emoji.
-- emoji stays '' until they're written (see internal/crossword/details.go).
ALTER TABLE crossword_puzzles ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE crossword_puzzles ADD COLUMN theme TEXT NOT NULL DEFAULT '';
ALTER TABLE crossword_puzzles ADD COLUMN emoji TEXT NOT NULL DEFAULT '';
