package wishlist

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/config"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"
)

// Things on a list that have no picture (typed by hand, from a shop that won't share its
// details, or added before pictures were searched for) get one found for them on each cron
// tick, a few at a time. Each thing is searched once per search provider: one that finds
// nothing isn't asked again until the provider changes (BRAVE_SEARCH_API_KEY set later
// retries everything Openverse couldn't find). wishlist_image_searches remembers who's been
// searched, and claiming a row there first keeps two ticks from doing the same thing.

const (
	// backfillPerTick is how many things one tick looks up: a tick every 15 minutes clears
	// a backlog quickly without leaning on the search's rate limit
	backfillPerTick = 15
	// backfillSearchTimeout bounds each search, so a slow one can't stall the tick
	backfillSearchTimeout = 8 * time.Second
)

var (
	backfillSearcherOnce sync.Once
	backfillSearcher     *imageSearcher
)

func sharedImageSearcher() *imageSearcher {
	backfillSearcherOnce.Do(func() {
		backfillSearcher = newImageSearcher(newPreviewer(false).client)
	})
	return backfillSearcher
}

// provider is which search s asks, as wishlist_image_searches records it
func (s *imageSearcher) provider() string {
	if s.braveKey != "" {
		return "brave"
	}
	return "openverse"
}

// find is Search without its forgiveness: a failed search is an error (so the thing is
// tried again later) rather than no pictures (which would mark it searched for good)
func (s *imageSearcher) find(ctx context.Context, q string) ([]string, error) {
	q = cleanQuery(q)
	if q == "" {
		return nil, nil
	}
	images, err := s.search(ctx, q)
	if words := strings.Fields(q); err == nil && len(images) == 0 && len(words) > 3 {
		images, err = s.search(ctx, strings.Join(words[len(words)-3:], " "))
	}
	return images, err
}

// tickFillPictures is the app's cron job
func tickFillPictures(ctx context.Context, _ *config.Config, db *sql.DB) error {
	_, err := fillMissingPictures(ctx, db, sharedImageSearcher(), backfillPerTick)
	return err
}

// fillMissingPictures finds pictures for up to limit things that have none and haven't been
// searched with s's provider, and says how many it gave one
func fillMissingPictures(ctx context.Context, db *sql.DB, s *imageSearcher, limit int) (int, error) {
	provider := s.provider()
	rows, err := db.QueryContext(ctx, `
		SELECT i.id, i.name
		FROM wishlist_items i
		LEFT JOIN wishlist_image_searches s ON s.item_id = i.id
		WHERE i.image_url = '' AND (s.item_id IS NULL OR (s.found = 0 AND s.provider != ?))
		ORDER BY i.id
		LIMIT ?`, provider, limit)
	if err != nil {
		return 0, err
	}
	type thing struct {
		id   int64
		name string
	}
	var things []thing
	for rows.Next() {
		var t thing
		if err := rows.Scan(&t.id, &t.name); err != nil {
			rows.Close()
			return 0, err
		}
		things = append(things, t)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}

	filled := 0
	for _, t := range things {
		// Claim it, so an overlapping tick leaves it be
		res, err := db.ExecContext(ctx, `
			INSERT INTO wishlist_image_searches (item_id, provider, found, searched_at)
			VALUES (?, ?, 0, CURRENT_TIMESTAMP)
			ON CONFLICT (item_id) DO UPDATE SET provider = excluded.provider, searched_at = CURRENT_TIMESTAMP
			WHERE wishlist_image_searches.provider != excluded.provider`, t.id, provider)
		if err != nil {
			return filled, err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			continue
		}

		searchCtx, cancel := context.WithTimeout(ctx, backfillSearchTimeout)
		images, err := s.find(searchCtx, t.name)
		cancel()
		if err != nil {
			// Likely the search is down or rate-limiting: let go of it and stop for this
			// tick, so it's tried again on a later one
			if _, undo := db.ExecContext(ctx, `DELETE FROM wishlist_image_searches WHERE item_id = ? AND found = 0`, t.id); undo != nil {
				log.Printf("wishlist picture backfill: letting go of %d: %v", t.id, undo)
			}
			return filled, fmt.Errorf("wishlist picture backfill: %w", err)
		}
		if len(images) == 0 {
			continue
		}
		// Only if it's still without one: someone may have added a picture meanwhile
		res, err = db.ExecContext(ctx, `UPDATE wishlist_items SET image_url = ? WHERE id = ? AND image_url = ''`, images[0], t.id)
		if err != nil {
			return filled, err
		}
		if n, _ := res.RowsAffected(); n > 0 {
			filled++
			if _, err := db.ExecContext(ctx, `UPDATE wishlist_image_searches SET found = 1 WHERE item_id = ?`, t.id); err != nil {
				return filled, err
			}
		}
	}
	if filled > 0 {
		log.Printf("wishlist picture backfill: found pictures for %d of %d things", filled, len(things))
	}
	return filled, nil
}
