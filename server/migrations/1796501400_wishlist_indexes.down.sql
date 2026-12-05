CREATE INDEX idx_friendships_user1 ON friendships (user1);
CREATE INDEX idx_friendships_user2 ON friendships (user2);
DROP INDEX idx_friendships_user1_state;
DROP INDEX idx_friendships_user2_state;

CREATE INDEX idx_wishlist_admins_user_id ON wishlist_admins (user_id);
CREATE INDEX idx_wishlist_viewers_user_id ON wishlist_viewers (user_id);
CREATE INDEX idx_wishlist_saved_user_id ON wishlist_saved (user_id);
DROP INDEX idx_wishlist_admins_user_list;
DROP INDEX idx_wishlist_viewers_user_list;
DROP INDEX idx_wishlist_saved_user_list;

DROP INDEX idx_wishlist_items_list_added_by;
DROP INDEX idx_wishlist_items_no_picture;
