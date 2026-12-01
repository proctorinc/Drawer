-- The mini crossword: NYT Minis replayed a month late, scraped from public answer sites.
-- A puzzle is keyed by the NYT date it first ran; it's played here LagDays later (see internal/crossword).

-- grid: JSON array of rows, one letter per square and '#' for a black square
-- clues: JSON array of {"direction": "across"|"down", "number": 1, "text": "..."}
CREATE TABLE crossword_puzzles (nyt_date TEXT PRIMARY KEY, width INTEGER NOT NULL, height INTEGER NOT NULL, grid TEXT NOT NULL, clues TEXT NOT NULL, author TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);

-- A finished puzzle. assisted: the player checked or revealed something on the way
CREATE TABLE crossword_solves (user_id TEXT NOT NULL, nyt_date TEXT NOT NULL, seconds INTEGER NOT NULL, assisted INTEGER NOT NULL DEFAULT 0, solved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, nyt_date), FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE, FOREIGN KEY (nyt_date) REFERENCES crossword_puzzles (nyt_date) ON DELETE CASCADE);

-- One row per weekly scrape, so it runs once a week however many servers or ticks ask
CREATE TABLE crossword_syncs (id INTEGER PRIMARY KEY AUTOINCREMENT, ran_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, fetched INTEGER NOT NULL DEFAULT 0, failed TEXT NOT NULL DEFAULT '');
