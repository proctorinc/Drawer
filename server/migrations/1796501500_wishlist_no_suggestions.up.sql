-- A list's admins can turn off givers' suggestions; they're on until they do. A new column
-- with a default only, so it's safe to run before the deploy lands.
ALTER TABLE wishlists ADD COLUMN no_suggestions INTEGER NOT NULL DEFAULT 0;
