package wishlist

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/config"
	"errors"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"
)

// Things on a list that have no picture (typed by hand, from a shop that won't share its
// details, or added before pictures were searched for) get a product photo found for them
// on each cron tick, a few at a time. Each thing is searched once per search provider: one
// that finds nothing isn't asked again until the provider changes. wishlist_image_searches
// remembers who's been searched and how its picture came to be, and claiming a row there
// first keeps two ticks from doing the same thing.
//
// Its found column says where a thing's picture came from:
const (
	// searchedNothing: searched, nothing good enough found
	searchedNothing = 0
	// searchedFound: the picture it has was found by the search
	searchedFound = 1
	// personChose: someone set or took off its picture themselves, so it's left alone
	personChose = 2
)

const (
	// backfillPerTick is how many things one tick looks up. UPCitemdb takes one search
	// every productSearchGap and about 100 a day, so a few per 15-minute tick stays well
	// inside both
	backfillPerTick = 4
	// backfillSearchTimeout bounds each search, waiting for its turn included
	backfillSearchTimeout = 30 * time.Second
	// renameSearchTimeout bounds the search for a renamed thing, which someone's waiting on
	renameSearchTimeout = 6 * time.Second
)

var (
	sharedSearcherOnce sync.Once
	sharedSearcher     *imageSearcher
)

// sharedImageSearcher is the one searcher the server uses, so UPCitemdb's pacing covers
// every search it makes
func sharedImageSearcher() *imageSearcher {
	sharedSearcherOnce.Do(func() {
		sharedSearcher = newImageSearcher(newPreviewer(false).client)
	})
	return sharedSearcher
}

// editSearcher is the searcher a renamed thing's new picture comes from; tests swap it
var editSearcher = sharedImageSearcher

// provider is which search s asks, as wishlist_image_searches records it
func (s *imageSearcher) provider() string {
	if s.braveKey != "" {
		return "brave"
	}
	return "upcitemdb"
}

// tickFillPictures is the app's cron job
func tickFillPictures(ctx context.Context, _ *config.Config, db *sql.DB) error {
	// Amazon short links first: a product link is better than none either way
	if _, err := resolveShortLinks(ctx, db, linkPreviewer(), shortLinksPerTick); err != nil {
		log.Printf("wishlist short links: %v", err)
	}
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
		WHERE i.image_url = '' AND (s.item_id IS NULL OR (s.found = ? AND s.provider != ?))
		ORDER BY i.id
		LIMIT ?`, searchedNothing, provider, limit)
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
			VALUES (?, ?, ?, CURRENT_TIMESTAMP)
			ON CONFLICT (item_id) DO UPDATE SET provider = excluded.provider, searched_at = CURRENT_TIMESTAMP
			WHERE wishlist_image_searches.provider != excluded.provider`, t.id, provider, searchedNothing)
		if err != nil {
			return filled, err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			continue
		}

		searchCtx, cancel := context.WithTimeout(ctx, backfillSearchTimeout)
		images, err := findPictures(searchCtx, s, t.name, true)
		cancel()
		if err != nil {
			// Likely the search is down or rate-limiting: let go of it and stop for this
			// tick, so it's tried again on a later one
			if _, undo := db.ExecContext(ctx, `DELETE FROM wishlist_image_searches WHERE item_id = ? AND found = ?`, t.id, searchedNothing); undo != nil {
				log.Printf("wishlist picture backfill: letting go of %d: %v", t.id, undo)
			}
			if errors.Is(err, errSearchBusy) {
				return filled, nil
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
			if _, err := db.ExecContext(ctx, `UPDATE wishlist_image_searches SET found = ? WHERE item_id = ?`, searchedFound, t.id); err != nil {
				return filled, err
			}
		}
	}
	if filled > 0 {
		log.Printf("wishlist picture backfill: found pictures for %d of %d things", filled, len(things))
	}
	return filled, nil
}

// findPictures is a search for a thing's name that reports a failed or busy search as an
// error, rather than as no pictures (which would mark the thing searched for good)
func findPictures(ctx context.Context, s *imageSearcher, name string, wait bool) ([]string, error) {
	q := cleanQuery(name)
	if q == "" {
		return nil, nil
	}
	images, err := s.search(ctx, q, wait)
	if err == nil {
		s.remember(strings.ToLower(q), images)
	}
	return images, err
}

// pictureOnEdit settles a thing's picture as it's changed, before it's saved. A picture
// someone changed or took off is theirs, and left alone from then on. A thing renamed
// whose picture was found for it (or that has none, or no link to have a shop's picture
// from) gets a new one for its new name, or none if nothing fits, and the backfill tries
// again later if the search was busy. A shop's own picture stays through a rename.
func pictureOnEdit(ctx context.Context, db *sql.DB, s *imageSearcher, itemID int64, in *ItemInput) error {
	var oldName, oldImage, oldURL string
	var found sql.NullInt64
	err := db.QueryRowContext(ctx, `
		SELECT i.name, i.image_url, i.url, s.found
		FROM wishlist_items i LEFT JOIN wishlist_image_searches s ON s.item_id = i.id
		WHERE i.id = ?`, itemID).Scan(&oldName, &oldImage, &oldURL, &found)
	if err != nil {
		return err
	}
	if in.Image != oldImage {
		return setSearched(ctx, db, itemID, "", personChose)
	}
	renamed := !strings.EqualFold(cleanQuery(in.Name), cleanQuery(oldName))
	foundForIt := oldImage == "" || (found.Valid && found.Int64 == searchedFound) || oldURL == ""
	if !renamed || !foundForIt || (found.Valid && found.Int64 == personChose && oldImage != "") {
		return nil
	}

	searchCtx, cancel := context.WithTimeout(ctx, renameSearchTimeout)
	images, err := findPictures(searchCtx, s, in.Name, false)
	cancel()
	if err != nil {
		// Busy or down: no picture for now, and the backfill finds one later
		in.Image = ""
		if !errors.Is(err, errSearchBusy) {
			log.Printf("wishlist picture for renamed %d: %v", itemID, err)
		}
		_, err := db.ExecContext(ctx, `DELETE FROM wishlist_image_searches WHERE item_id = ?`, itemID)
		return err
	}
	if len(images) == 0 {
		in.Image = ""
		return setSearched(ctx, db, itemID, s.provider(), searchedNothing)
	}
	in.Image = images[0]
	return setSearched(ctx, db, itemID, s.provider(), searchedFound)
}

func setSearched(ctx context.Context, db *sql.DB, itemID int64, provider string, found int) error {
	_, err := db.ExecContext(ctx, `
		INSERT INTO wishlist_image_searches (item_id, provider, found, searched_at)
		VALUES (?, ?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT (item_id) DO UPDATE SET provider = excluded.provider, found = excluded.found,
			searched_at = CURRENT_TIMESTAMP`, itemID, provider, found)
	return err
}
