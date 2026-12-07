package wishlist

import (
	"context"
	"database/sql"
	"fmt"
)

// maxBatch is the most one paste adds at once
const maxBatch = 50

// AddItems puts several things on a list at once, from a pasted list: all of them, or
// none if any is wrong. Like AddItem, an admin's are the list's own and anyone else's are
// suggestions.
func AddItems(ctx context.Context, db *sql.DB, listID, userID string, items []ItemInput) error {
	if len(items) == 0 {
		return invalid("Add at least one thing")
	}
	if len(items) > maxBatch {
		return invalid("Add up to %d things at a time", maxBatch)
	}
	a, err := load(ctx, db, listID, userID)
	if err != nil {
		return err
	}
	if !a.admin && ended(a.settings.Date) {
		return errEnded
	}
	for i := range items {
		// A giver's are always things they already bought off the list, never ideas
		items[i].Extra = !a.admin
		if err := items[i].clean(); err != nil {
			if len(items) == 1 {
				return err
			}
			return invalid("Thing %d: %s", i+1, err.Error())
		}
		if err := checkForWhom(ctx, db, listID, a.settings, items[i].ForWhom); err != nil {
			return err
		}
	}

	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM wishlist_items WHERE wishlist_id = ?`, listID).Scan(&count); err != nil {
		return err
	}
	if count+len(items) > maxItems {
		if count >= maxItems {
			return invalid("This list is full")
		}
		return invalid("That's too many: the list has room for %d more", maxItems-count)
	}
	for _, item := range items {
		if err := insertItem(ctx, tx, listID, userID, item); err != nil {
			return fmt.Errorf("adding %q: %w", item.Name, err)
		}
	}
	return tx.Commit()
}
