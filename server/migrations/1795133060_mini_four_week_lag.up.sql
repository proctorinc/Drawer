-- Late Edition plays each puzzle four weeks after it was published instead of 30 days, so
-- every puzzle lands on its own weekday and the big Saturday one plays on a Saturday (see
-- internal/crossword sourceLagDays). Days already played keep their puzzles. The ones
-- synced ahead (after today, UTC, like the Daily Doodle's day; nobody can have solved them
-- yet) are dropped, and the sync log cleared so the next check refetches them at once.
-- Two published puzzles are skipped by the switch, once; none repeat.
DELETE FROM crossword_puzzles WHERE day > date('now');
DELETE FROM crossword_syncs;

-- One row per day an admin was warned about the minis (see internal/crossword/health.go),
-- so the warning goes out at most once a day however many servers or ticks check
CREATE TABLE crossword_alerts (day TEXT PRIMARY KEY, problems TEXT NOT NULL, sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
