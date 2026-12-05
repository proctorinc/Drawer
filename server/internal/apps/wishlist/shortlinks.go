package wishlist

import (
	"context"
	"database/sql"
	"log"
	"net/url"
	"sync"
	"time"
)

// Things added with an Amazon short link (a.co/d/…, amzn.to/…) before those were followed
// to their product keep the short link, which says nothing about the product: no cart
// button, no product page to read. Each cron tick follows a few of them and keeps the
// amazon.com/dp/<ASIN> link they lead to.

const (
	// shortLinksPerTick is how many short links one tick follows
	shortLinksPerTick = 10
	// shortLinkTimeout bounds following one
	shortLinkTimeout = 15 * time.Second
)

// shortLinkHosts are Amazon's link shorteners
var shortLinkHosts = []string{"a.co", "amzn.to", "amzn.eu"}

var (
	// shortLinksTried are the things this server has followed already, so a short link
	// that leads nowhere isn't followed again every tick (until the next deploy)
	shortLinksTried   = map[int64]bool{}
	shortLinksTriedMu sync.Mutex

	sharedLinkPreviewerOnce sync.Once
	sharedLinkPreviewer     *previewer
)

// linkPreviewer is the previewer the backfill follows short links with; tests swap it
var linkPreviewer = func() *previewer {
	sharedLinkPreviewerOnce.Do(func() { sharedLinkPreviewer = newPreviewer(false) })
	return sharedLinkPreviewer
}

// resolveShortLinks swaps up to limit things' Amazon short links for the product links
// they lead to, and says how many it changed
func resolveShortLinks(ctx context.Context, db *sql.DB, p *previewer, limit int) (int, error) {
	// Fetch more than limit, since some may have been tried already
	where, args := "", []any{}
	for i, host := range shortLinkHosts {
		if i > 0 {
			where += " OR "
		}
		where += "url LIKE ? OR url LIKE ?"
		args = append(args, "https://"+host+"/%", "http://"+host+"/%")
	}
	rows, err := db.QueryContext(ctx, `SELECT id, url FROM wishlist_items WHERE `+where+` ORDER BY id LIMIT 200`, args...)
	if err != nil {
		return 0, err
	}
	type thing struct {
		id   int64
		link string
	}
	var things []thing
	shortLinksTriedMu.Lock()
	for rows.Next() {
		var t thing
		if err := rows.Scan(&t.id, &t.link); err != nil {
			shortLinksTriedMu.Unlock()
			rows.Close()
			return 0, err
		}
		if !shortLinksTried[t.id] && len(things) < limit {
			shortLinksTried[t.id] = true
			things = append(things, t)
		}
	}
	shortLinksTriedMu.Unlock()
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}

	changed := 0
	for _, t := range things {
		linkCtx, cancel := context.WithTimeout(ctx, shortLinkTimeout)
		preview, err := p.Preview(linkCtx, t.link)
		cancel()
		if err != nil || preview.URL == t.link {
			continue
		}
		u, err := url.Parse(preview.URL)
		if err != nil || !isAmazon(u) || !asinPath.MatchString(u.Path) {
			continue
		}
		// Only if it's still the short link: someone may have changed it meanwhile
		res, err := db.ExecContext(ctx, `UPDATE wishlist_items SET url = ? WHERE id = ? AND url = ?`, preview.URL, t.id, t.link)
		if err != nil {
			return changed, err
		}
		if n, _ := res.RowsAffected(); n > 0 {
			changed++
		}
	}
	if changed > 0 {
		log.Printf("wishlist short links: followed %d of %d to their products", changed, len(things))
	}
	return changed, nil
}
