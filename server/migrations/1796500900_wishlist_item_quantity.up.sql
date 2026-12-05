-- How many of a thing the list wants ("socks ×3"). A new column with a default only, so
-- it's safe to run before the deploy lands.
ALTER TABLE wishlist_items ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1;
