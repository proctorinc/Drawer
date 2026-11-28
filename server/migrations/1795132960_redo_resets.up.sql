-- A redo an admin gives for a day the player already drew lets them wipe that drawing and
-- start the day over. reset_at is when they did; reset_redo keeps whether the wiped drawing
-- was itself a redo, so drawing the day again counts toward streaks just as it did.
ALTER TABLE redo_grants ADD COLUMN reset_at TIMESTAMP;
ALTER TABLE redo_grants ADD COLUMN reset_redo INTEGER NOT NULL DEFAULT 0;
