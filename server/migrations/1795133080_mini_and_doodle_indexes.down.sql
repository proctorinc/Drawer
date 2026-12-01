DROP INDEX IF EXISTS idx_crossword_solves_day;
DROP INDEX IF EXISTS idx_crossword_puzzles_undescribed;
DROP INDEX IF EXISTS idx_crossword_puzzles_source_url;
DROP INDEX IF EXISTS idx_user_submissions_day;

CREATE INDEX idx_user_submissions_user_day ON user_submissions (user_id, day);
CREATE INDEX idx_user_achievements_user_id_achievement_id ON user_achievements (user_id, achievement_id);
CREATE INDEX idx_user_achievements_user_id ON user_achievements (user_id);
CREATE INDEX idx_user_stat_updates_user_id ON user_stat_calculations (user_id);
CREATE INDEX idx_user_stat_updates_stat_type ON user_stat_calculations (stat_type);
