-- Wishlist has two states for a thing: open, or got. Anything claimed but never marked bought
-- becomes bought (as of when it was claimed), and triggers keep a claim from ever existing
-- without bought_at. It only changes data and adds triggers, so it's safe to run before the
-- deploy lands: the old code's claim-then-mark-bought still works, the claim just comes out
-- bought already.
UPDATE wishlist_items SET bought_at = COALESCE(claimed_at, CURRENT_TIMESTAMP)
WHERE claimed_by IS NOT NULL AND bought_at IS NULL;

CREATE TRIGGER wishlist_items_claim_is_bought_insert AFTER INSERT ON wishlist_items
WHEN NEW.claimed_by IS NOT NULL AND NEW.bought_at IS NULL
BEGIN
    UPDATE wishlist_items SET bought_at = COALESCE(NEW.claimed_at, CURRENT_TIMESTAMP) WHERE id = NEW.id;
END;

CREATE TRIGGER wishlist_items_claim_is_bought_update AFTER UPDATE OF claimed_by, bought_at ON wishlist_items
WHEN NEW.claimed_by IS NOT NULL AND NEW.bought_at IS NULL
BEGIN
    UPDATE wishlist_items SET bought_at = COALESCE(NEW.claimed_at, CURRENT_TIMESTAMP) WHERE id = NEW.id;
END;
