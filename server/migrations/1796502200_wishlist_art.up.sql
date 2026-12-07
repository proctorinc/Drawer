-- The drawn background a list's runners picked for it (src/wish/covers/art/<name>.svg).
-- '' leaves it to the list's words, as before.
-- A new defaulted column only, so it's safe to run before the deploy lands.
ALTER TABLE wishlists ADD COLUMN art TEXT NOT NULL DEFAULT '';
