-- Turso bills rows read, so lookups that scanned whole tables get indexes.

-- A puzzle's solves by day: the heatmap (every solve of a day) and the cascade when a
-- puzzle is replaced. The primary key leads with user_id, so it can't serve these.
CREATE INDEX idx_crossword_solves_day ON crossword_solves (day);

-- The details writer asks for puzzles not yet described every sync check; once they're
-- all described the partial index is empty, so the ask reads nothing.
CREATE INDEX idx_crossword_puzzles_undescribed ON crossword_puzzles (day) WHERE described = 0;

-- Stand-ins check a source page hasn't already been some day's mini
CREATE INDEX idx_crossword_puzzles_source_url ON crossword_puzzles (source_url);

-- Doodles by day across everyone: today's count and the admin stats by day. The
-- (user_id, day) indexes lead with user_id, so these walked every doodle.
CREATE INDEX idx_user_submissions_day ON user_submissions (day);

-- Duplicates of the UNIQUE constraints' own indexes (or of each other): every one was
-- written on each insert and never chosen over its twin.
DROP INDEX IF EXISTS idx_user_submissions_user_day;
DROP INDEX IF EXISTS idx_user_achievements_user_id_achievement_id;
DROP INDEX IF EXISTS idx_user_achievements_user_id;
DROP INDEX IF EXISTS idx_user_stat_updates_user_id;
DROP INDEX IF EXISTS idx_user_stat_updates_stat_type;
