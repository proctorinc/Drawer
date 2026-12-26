DELETE FROM announcement_views WHERE announcement_id = 'announce-doodlemas-last-chance';
DELETE FROM announcements WHERE id = 'announce-doodlemas-last-chance';
UPDATE events SET ends_at = '2027-01-01T00:00:00Z'
WHERE slug = 'christmas-2026' AND ends_at = '2027-01-08T00:00:00Z';
