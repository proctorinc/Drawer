-- People's real names, which Wishlist asks for, and what each wishlist is for (it picks the
-- list's colors). Both only add columns, so this is safe to run before the deploy lands.
ALTER TABLE users ADD COLUMN full_name TEXT NOT NULL DEFAULT '';
ALTER TABLE wishlists ADD COLUMN occasion TEXT NOT NULL DEFAULT '';
