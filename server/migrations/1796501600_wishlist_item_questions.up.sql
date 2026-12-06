-- Givers' questions about a thing on a list ("which size?"), answered by its runners.
-- Everyone who sees the thing sees them. A new table only, so it's safe to run before the
-- deploy lands.
CREATE TABLE wishlist_item_questions (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL,
    asked_by TEXT NOT NULL,
    question TEXT NOT NULL,
    -- '' until it's answered
    answer TEXT NOT NULL DEFAULT '',
    answered_by TEXT,
    asked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    answered_at TIMESTAMP,
    FOREIGN KEY (item_id) REFERENCES wishlist_items (id) ON DELETE CASCADE,
    FOREIGN KEY (asked_by) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (answered_by) REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX idx_wishlist_item_questions_item ON wishlist_item_questions (item_id, id);
