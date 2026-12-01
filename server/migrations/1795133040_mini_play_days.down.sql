CREATE TABLE crossword_puzzles_prev (nyt_date TEXT PRIMARY KEY, width INTEGER NOT NULL, height INTEGER NOT NULL, grid TEXT NOT NULL, clues TEXT NOT NULL, author TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, title TEXT NOT NULL DEFAULT '', theme TEXT NOT NULL DEFAULT '', emoji TEXT NOT NULL DEFAULT '');
INSERT INTO crossword_puzzles_prev (nyt_date, width, height, grid, clues, author, source_url, created_at, title, theme, emoji)
  SELECT date(day, '-30 days'), width, height, grid, clues, author, source_url, created_at, title, theme, emoji FROM crossword_puzzles;

CREATE TABLE crossword_solves_prev (user_id TEXT NOT NULL, nyt_date TEXT NOT NULL, seconds INTEGER NOT NULL, assisted INTEGER NOT NULL DEFAULT 0, solved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, checks TEXT NOT NULL DEFAULT '[]', PRIMARY KEY (user_id, nyt_date), FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE, FOREIGN KEY (nyt_date) REFERENCES crossword_puzzles_prev (nyt_date) ON DELETE CASCADE);
INSERT INTO crossword_solves_prev (user_id, nyt_date, seconds, assisted, solved_at, checks)
  SELECT user_id, date(day, '-30 days'), seconds, assisted, solved_at, checks FROM crossword_solves;

DROP TABLE crossword_solves;
DROP TABLE crossword_puzzles;
ALTER TABLE crossword_puzzles_prev RENAME TO crossword_puzzles;
ALTER TABLE crossword_solves_prev RENAME TO crossword_solves;
