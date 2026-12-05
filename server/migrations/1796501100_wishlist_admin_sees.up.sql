-- What each of a list's admins sees of what's been bought, so one list can keep it from the
-- friend it's for and show it to the friends shopping with its maker. Every admin starts
-- with what the list as a whole said; the maker of a list for someone always sees it all.
-- wishlists.admins_see stays for the code that's running until the deploy lands, so this is
-- safe to run first.
ALTER TABLE wishlist_admins ADD COLUMN sees TEXT NOT NULL DEFAULT 'nothing' CHECK (sees IN ('everything', 'taken', 'nothing'));
UPDATE wishlist_admins SET sees = (SELECT w.admins_see FROM wishlists w WHERE w.id = wishlist_admins.wishlist_id);
UPDATE wishlist_admins SET sees = 'everything' WHERE EXISTS (
	SELECT 1 FROM wishlists w
	WHERE w.id = wishlist_admins.wishlist_id AND w.kind = 'someone' AND w.created_by = wishlist_admins.user_id);
