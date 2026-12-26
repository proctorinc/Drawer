-- Doodlemas stays up a week longer (its last day is now Jan 7, not Dec 31): a last chance to
-- draw the countdown days you missed. The app dresses up an event's last week by itself.
UPDATE events SET ends_at = '2027-01-08T00:00:00Z'
WHERE slug = 'christmas-2026' AND ends_at = '2027-01-01T00:00:00Z';

INSERT OR IGNORE INTO announcements (id, title, body, art, cta_label, cta_url, position, active, starts_at, expires_at)
VALUES ('announce-doodlemas-last-chance', 'one more week!',
        'Missed a day of Doodlemas? Tap its ornament to catch up. You''ve got till January 7.',
        'last_chance', 'finish my tree', '/draw/event/christmas-2026', 0, 1, '2027-01-01T00:00:00Z', '2027-01-08T00:00:00Z');
