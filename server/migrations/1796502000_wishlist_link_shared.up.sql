-- Sharing a list's link with people who aren't friends is its own switch now, beside who
-- of the admins' friends see it ('friends' or 'chosen'). A list that was 'link' showed on
-- all its admins' friends' home pages too, so it's 'friends' with its link shared; the
-- server reads 'link' that way, so those rows are left as they are.
-- A new defaulted column only, so it's safe to run before the deploy lands.
ALTER TABLE wishlists ADD COLUMN link_shared INTEGER NOT NULL DEFAULT 0;
UPDATE wishlists SET link_shared = 1 WHERE visibility = 'link';
