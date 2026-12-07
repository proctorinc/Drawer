-- Each app (doodle, crossword, wishlist) has its own address, so a browser subscribes to
-- pushes once per app: the app it subscribed from, so one app's notifications never reach
-- another's subscription. Every subscription before now was the Daily Doodle's.
-- New columns and tables only: safe to run before the deploy lands (and it must, as the
-- new code reads push_subscriptions.app).
ALTER TABLE push_subscriptions ADD COLUMN app TEXT NOT NULL DEFAULT 'doodle';

-- One app's notifications paused for a person, on every device
CREATE TABLE notification_settings (
    user_id TEXT NOT NULL,
    app TEXT NOT NULL,
    paused INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, app),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- What a person hears about one wishlist. No row: its runners hear about everything they
-- can see, and givers about nothing until they ring the list's bell.
CREATE TABLE wishlist_notify (
    wishlist_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    -- Something on it was claimed, or a giver posted something they got
    bought INTEGER NOT NULL DEFAULT 0,
    -- Its runners added something
    added INTEGER NOT NULL DEFAULT 0,
    -- For runners, a giver asked something; for givers, a question was answered
    questions INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (wishlist_id, user_id),
    FOREIGN KEY (wishlist_id) REFERENCES wishlists (id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX idx_wishlist_notify_user ON wishlist_notify (user_id);
