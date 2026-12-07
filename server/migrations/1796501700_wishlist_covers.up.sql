-- A list's own cover picture, behind the top of the list in place of its drawn background.
-- Kept here, shrunk by the browser first, and served from /wishlist/covers/<key>; a new
-- picture gets a new key. Picking one is hidden in the app for now. A new table only, so
-- it's safe to run before the deploy lands, and it must be: the list page reads it.
CREATE TABLE wishlist_covers (
    wishlist_id TEXT PRIMARY KEY,
    -- Random: the picture's link, so it loads without signing in
    key TEXT NOT NULL UNIQUE,
    image BLOB NOT NULL,
    content_type TEXT NOT NULL,
    -- Which part of the picture shows, top (0) to bottom (100)
    focus_y INTEGER NOT NULL DEFAULT 50,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (wishlist_id) REFERENCES wishlists (id) ON DELETE CASCADE
);
