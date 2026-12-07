-- On a list for "us", which of its people a thing is for: one of its admins' user ids, or
-- 'named' for the other half named but not on here (wishlists.for_name). NULL is for
-- everyone, or no one in particular. No foreign key: someone who leaves the list just
-- leaves the thing for no one in particular, which the server works out as it reads.
-- A new nullable column only, so it's safe to run before the deploy lands.
ALTER TABLE wishlist_items ADD COLUMN for_whom TEXT;
