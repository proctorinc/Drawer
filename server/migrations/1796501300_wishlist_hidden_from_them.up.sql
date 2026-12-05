-- A list for someone can be hidden from the friend it's for: they don't run it and can't
-- open it, even with its link or as a friend of its admins. A new column with a default
-- only, so it's safe to run before the deploy lands.
ALTER TABLE wishlists ADD COLUMN hidden_from_them INTEGER NOT NULL DEFAULT 0;
