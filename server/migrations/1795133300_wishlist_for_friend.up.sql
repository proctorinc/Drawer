-- A list for someone can be for a friend on here: they run it with its maker, and it wears
-- their face. No foreign key, so the down migration can drop it: a deleted user just leaves
-- the list without a face. Only adds a column, so this is safe to run before the deploy lands.
ALTER TABLE wishlists ADD COLUMN for_user TEXT;
