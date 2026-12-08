-- A giver's "I got some" of a thing: a gift they got, posted like one got off the list
-- (extra), pointing at the thing it's some of, which stays open for the others ("coffee
-- beans": they got one kind).
-- A new nullable column only, so it's safe to run before the deploy lands.
ALTER TABLE wishlist_items ADD COLUMN of_item INTEGER REFERENCES wishlist_items (id) ON DELETE SET NULL;
