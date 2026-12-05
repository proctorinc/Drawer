-- The answers to a thing's optional questions (size, color, "exactly this one"), as a JSON
-- object of question to answer. A new column with a default only, so it's safe to run
-- before the deploy lands.
ALTER TABLE wishlist_items ADD COLUMN details TEXT NOT NULL DEFAULT '{}';
