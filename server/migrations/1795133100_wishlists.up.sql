-- Wishlist (wishlist.mattyp.app): lists people make for an occasion, which their friends
-- can see and claim gifts from. See server/internal/apps/wishlist.

CREATE TABLE wishlists (
    -- Random and short: it's the list's link (/wish/<id>)
    id TEXT PRIMARY KEY,
    -- Who it's for: 'me' (the maker), 'someone' (a kid, a parent: the makers shop for them),
    -- 'us' (the makers together, like a couple)
    kind TEXT NOT NULL CHECK (kind IN ('me', 'someone', 'us')),
    title TEXT NOT NULL,
    -- More about it, for the givers: what it's for, sizes, what they're into
    description TEXT NOT NULL DEFAULT '',
    -- The person it's for, when kind is 'someone' ("Judah")
    for_name TEXT NOT NULL DEFAULT '',
    -- The occasion's day (YYYY-MM-DD): the list ends after it. None keeps it going.
    occasion_date TEXT,
    -- Who can see it: anyone with the link, the admins' friends, or just the viewers chosen
    visibility TEXT NOT NULL CHECK (visibility IN ('link', 'friends', 'chosen')),
    -- What the list's admins see of gifts claimed: who's getting what, only that it's taken,
    -- or nothing (a surprise)
    admins_see TEXT NOT NULL CHECK (admins_see IN ('everything', 'taken', 'nothing')),
    created_by TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX idx_wishlists_created_by ON wishlists (created_by);

-- Who runs a list: its maker, and anyone they share it with
CREATE TABLE wishlist_admins (
    wishlist_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    PRIMARY KEY (wishlist_id, user_id),
    FOREIGN KEY (wishlist_id) REFERENCES wishlists (id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX idx_wishlist_admins_user_id ON wishlist_admins (user_id);

-- Who may see a list whose visibility is 'chosen'
CREATE TABLE wishlist_viewers (
    wishlist_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    PRIMARY KEY (wishlist_id, user_id),
    FOREIGN KEY (wishlist_id) REFERENCES wishlists (id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX idx_wishlist_viewers_user_id ON wishlist_viewers (user_id);

-- The things on a list. One added by someone who isn't an admin is a suggestion: an idea
-- for the other givers.
CREATE TABLE wishlist_items (
    id INTEGER PRIMARY KEY,
    wishlist_id TEXT NOT NULL,
    name TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '',
    -- A picture of it: the store's, from the link's preview
    image_url TEXT NOT NULL DEFAULT '',
    price TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    -- Starred: wanted most
    starred INTEGER NOT NULL DEFAULT 0,
    -- A gift a giver got that wasn't on the list, posted so the others know
    extra INTEGER NOT NULL DEFAULT 0,
    added_by TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    -- Who's getting it, and once they have it
    claimed_by TEXT,
    claimed_at TIMESTAMP,
    bought_at TIMESTAMP,
    FOREIGN KEY (wishlist_id) REFERENCES wishlists (id) ON DELETE CASCADE,
    FOREIGN KEY (added_by) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (claimed_by) REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX idx_wishlist_items_wishlist_id ON wishlist_items (wishlist_id);

-- Lists someone opened from a shared link, so they're on their home page after
CREATE TABLE wishlist_saved (
    wishlist_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    saved_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (wishlist_id, user_id),
    FOREIGN KEY (wishlist_id) REFERENCES wishlists (id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX idx_wishlist_saved_user_id ON wishlist_saved (user_id);
