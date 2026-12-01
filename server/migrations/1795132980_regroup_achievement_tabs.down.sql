UPDATE achievements SET category = 'streaks' WHERE achievement_field = 'SUBMISSION_STREAK';
UPDATE achievements SET category = 'levels' WHERE achievement_field = 'LEVEL';
UPDATE achievements SET category = 'judges', path = NULL WHERE id IN ('grinch-zero', 'grinch-side');
UPDATE achievements SET category = 'drawing', path = 'thanksgiving_total' WHERE id = 'thanksgiving-doodle';
