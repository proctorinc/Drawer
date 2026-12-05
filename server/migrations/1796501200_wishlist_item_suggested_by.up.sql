-- Who first suggested a thing an admin then took on as the list's own, to keep their
-- credit once added_by is the admin. NULL for everything else. A new nullable column only,
-- so it's safe to run before the deploy lands.
ALTER TABLE wishlist_items ADD COLUMN suggested_by TEXT REFERENCES users (id) ON DELETE SET NULL;
