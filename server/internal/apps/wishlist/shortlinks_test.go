package wishlist

import (
	"context"
	"database/sql"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func urlOf(t *testing.T, db *sql.DB, name string) string {
	t.Helper()
	var u string
	if err := db.QueryRowContext(context.Background(), `SELECT url FROM wishlist_items WHERE name = ?`, name).Scan(&u); err != nil {
		t.Fatal(err)
	}
	return u
}

func TestResolveShortLinks(t *testing.T) {
	// a.co/d/good leads to an Amazon product whose page turns us away, like Amazon's
	// often does; a.co/d/gone leads nowhere
	var fetches atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fetches.Add(1)
		switch {
		case strings.HasPrefix(r.Host, "www.amazon.com"):
			http.Error(w, "robot check", http.StatusServiceUnavailable)
		case r.URL.Path == "/d/good":
			http.Redirect(w, r, "http://www.amazon.com/Kite/dp/B000000001?ref_=cm_sw_r", http.StatusMovedPermanently)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	p := newPreviewer(true)
	addr := srv.Listener.Addr().String()
	p.client.Transport = &http.Transport{DialContext: func(ctx context.Context, network, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, network, addr)
	}}
	shortLinksTriedMu.Lock()
	shortLinksTried = map[int64]bool{}
	shortLinksTriedMu.Unlock()

	ctx := context.Background()
	db := newDB(t)
	mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), Items: []ItemInput{
		{Name: "kite", URL: "http://a.co/d/good"},
		{Name: "gone", URL: "http://a.co/d/gone"},
		{Name: "socks", URL: "https://www.rei.com/product/1/socks"},
	}})

	changed, err := resolveShortLinks(ctx, db, p, 10)
	if err != nil || changed != 1 {
		t.Fatalf("changed %d, %v", changed, err)
	}
	if got := urlOf(t, db, "kite"); got != "https://www.amazon.com/dp/B000000001" {
		t.Errorf("kite's link: %s", got)
	}
	if got := urlOf(t, db, "gone"); got != "http://a.co/d/gone" {
		t.Errorf("a short link that leads nowhere became %s", got)
	}
	if got := urlOf(t, db, "socks"); got != "https://www.rei.com/product/1/socks" {
		t.Errorf("a shop's own link became %s", got)
	}

	// The one that led nowhere isn't followed again on the next tick
	before := fetches.Load()
	if changed, err := resolveShortLinks(ctx, db, p, 10); err != nil || changed != 0 || fetches.Load() != before {
		t.Errorf("second tick: changed %d, %v, %d more fetches", changed, err, fetches.Load()-before)
	}
}
