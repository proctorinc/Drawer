-- Which things on wishlists have had a picture searched for, by which search, and whether
-- it found one (internal/apps/wishlist/backfill.go). A new table only, so it's safe to run
-- before the deploy lands.
CREATE TABLE wishlist_image_searches (
    item_id INTEGER PRIMARY KEY,
    provider TEXT NOT NULL,
    found INTEGER NOT NULL DEFAULT 0,
    searched_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (item_id) REFERENCES wishlist_items (id) ON DELETE CASCADE
);
