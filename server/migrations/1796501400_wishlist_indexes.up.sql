-- Indexes shaped to how the Wishlist (and every friends-of lookup) queries. Indexes only, so
-- it's safe to run before or after the deploy lands. New ones go in before the ones they
-- replace are dropped, so no query is ever left without one.

-- "Friends of X" is `user1 = ? AND state = 'accepted'` (and the same on user2). Without
-- these SQLite picked idx_friendships_state, which has two values and narrows nothing.
-- Covering, so the friend's id comes straight from the index.
CREATE INDEX idx_friendships_user1_state ON friendships (user1, state, user2);
CREATE INDEX idx_friendships_user2_state ON friendships (user2, state, user1);
-- Prefixes of the above (user1 also of the primary key)
DROP INDEX idx_friendships_user1;
DROP INDEX idx_friendships_user2;

-- "Lists userID runs / is a chosen viewer of / saved": covering, so the list ids come
-- straight from the index instead of a lookup per row
CREATE INDEX idx_wishlist_admins_user_list ON wishlist_admins (user_id, wishlist_id);
CREATE INDEX idx_wishlist_viewers_user_list ON wishlist_viewers (user_id, wishlist_id);
CREATE INDEX idx_wishlist_saved_user_list ON wishlist_saved (user_id, wishlist_id);
DROP INDEX idx_wishlist_admins_user_id;
DROP INDEX idx_wishlist_viewers_user_id;
DROP INDEX idx_wishlist_saved_user_id;

-- Each list summary counts the things its admins added: (wishlist_id, added_by) answers
-- that from the index alone. idx_wishlist_items_wishlist_id stays: it reads a list's
-- things in id order without a sort.
CREATE INDEX idx_wishlist_items_list_added_by ON wishlist_items (wishlist_id, added_by);

-- The picture backfill runs every tick looking for things with no picture; this keeps it
-- to those instead of reading every thing on every list
CREATE INDEX idx_wishlist_items_no_picture ON wishlist_items (id) WHERE image_url = '';
