-- Late Edition keys each puzzle, and each solve, by the day it's played here instead of the
-- date it was first published: 30 days on. The tables are rebuilt with the column renamed,
-- since SQLite can't change a primary key in place.
CREATE TABLE crossword_puzzles_next (day TEXT PRIMARY KEY, width INTEGER NOT NULL, height INTEGER NOT NULL, grid TEXT NOT NULL, clues TEXT NOT NULL, author TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, title TEXT NOT NULL DEFAULT '', theme TEXT NOT NULL DEFAULT '', emoji TEXT NOT NULL DEFAULT '');
INSERT INTO crossword_puzzles_next (day, width, height, grid, clues, author, source_url, created_at, title, theme, emoji)
  SELECT date(nyt_date, '+30 days'), width, height, grid, clues, author, source_url, created_at, title, theme, emoji FROM crossword_puzzles;

CREATE TABLE crossword_solves_next (user_id TEXT NOT NULL, day TEXT NOT NULL, seconds INTEGER NOT NULL, assisted INTEGER NOT NULL DEFAULT 0, solved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, checks TEXT NOT NULL DEFAULT '[]', PRIMARY KEY (user_id, day), FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE, FOREIGN KEY (day) REFERENCES crossword_puzzles_next (day) ON DELETE CASCADE);
INSERT INTO crossword_solves_next (user_id, day, seconds, assisted, solved_at, checks)
  SELECT user_id, date(nyt_date, '+30 days'), seconds, assisted, solved_at, checks FROM crossword_solves;

DROP TABLE crossword_solves;
DROP TABLE crossword_puzzles;
ALTER TABLE crossword_puzzles_next RENAME TO crossword_puzzles;
ALTER TABLE crossword_solves_next RENAME TO crossword_solves;
