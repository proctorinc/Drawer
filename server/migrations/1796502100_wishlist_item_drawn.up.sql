-- A thing whose picture its runner would rather not show: the drawing of its kind stands
-- in, and the picture is kept to swap back to.
-- A new defaulted column only, so it's safe to run before the deploy lands.
ALTER TABLE wishlist_items ADD COLUMN drawn INTEGER NOT NULL DEFAULT 0;
