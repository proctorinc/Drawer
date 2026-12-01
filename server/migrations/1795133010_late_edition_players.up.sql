-- Late Edition is opt-in: a row here means the player has joined, and their friends who
-- have joined too see their times.
CREATE TABLE crossword_players (user_id TEXT PRIMARY KEY, joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE);
