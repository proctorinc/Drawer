package wishlist

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestFillMissingPictures(t *testing.T) {
	var searches atomic.Int32
	var down atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		searches.Add(1)
		if down.Load() {
			http.Error(w, "slow down", http.StatusTooManyRequests)
			return
		}
		q := r.URL.Query().Get("q")
		var results []any
		if q != "a thing nobody has photographed" && q != "nobody has photographed" {
			results = append(results, map[string]any{"thumbnail": "https://pics.example.com/" + r.URL.Path[1:] + "/" + q})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"results": results})
	}))
	defer server.Close()
	searcher := func(brave bool) *imageSearcher {
		s := newImageSearcher(server.Client())
		s.openverseURL, s.braveURL = server.URL+"/openverse", server.URL+"/brave"
		if brave {
			s.braveKey = "k"
		}
		return s
	}

	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends, SeeNothing), Items: []ItemInput{
		{Name: "dinosaur pajamas"},
		{Name: "a lamp", Image: "https://shop.example.com/lamp.jpg"},
		{Name: "a thing nobody has photographed"},
		{Name: "cozy socks"},
	}})
	picture := func(name string) string {
		t.Helper()
		var img string
		if err := db.QueryRowContext(ctx, `SELECT image_url FROM wishlist_items WHERE wishlist_id = ? AND name = ?`, id, name).Scan(&img); err != nil {
			t.Fatal(err)
		}
		return img
	}

	// The search is down: nothing is filled, nothing is marked searched, and the tick stops
	down.Store(true)
	if _, err := fillMissingPictures(ctx, db, searcher(false), 10); err == nil {
		t.Error("a failing search wasn't reported")
	}
	if n := searches.Load(); n != 1 {
		t.Errorf("kept searching after a failure: %d searches", n)
	}
	down.Store(false)

	// Two at a time: the first two without pictures, in the order they were added
	filled, err := fillMissingPictures(ctx, db, searcher(false), 2)
	if err != nil || filled != 1 {
		t.Fatalf("filled %d, %v; want 1 (one of the two finds nothing)", filled, err)
	}
	if got := picture("dinosaur pajamas"); got != "https://pics.example.com/openverse/dinosaur pajamas" {
		t.Errorf("pajamas got %q", got)
	}
	if got := picture("a lamp"); got != "https://shop.example.com/lamp.jpg" {
		t.Errorf("a picture it already had changed to %q", got)
	}
	if filled, _ := fillMissingPictures(ctx, db, searcher(false), 10); filled != 1 || picture("cozy socks") == "" {
		t.Errorf("the rest: filled %d, socks %q", filled, picture("cozy socks"))
	}

	// Each thing is searched once per provider: a second pass asks nothing
	before := searches.Load()
	if filled, _ := fillMissingPictures(ctx, db, searcher(false), 10); filled != 0 || searches.Load() != before {
		t.Errorf("searched again: filled %d, %d more searches", filled, searches.Load()-before)
	}

	// Someone takes a found picture off: it isn't put back
	if _, err := db.ExecContext(ctx, `UPDATE wishlist_items SET image_url = '' WHERE name = 'dinosaur pajamas'`); err != nil {
		t.Fatal(err)
	}
	if filled, _ := fillMissingPictures(ctx, db, searcher(false), 10); filled != 0 || picture("dinosaur pajamas") != "" {
		t.Error("a picture someone took off came back")
	}

	// A new provider tries again what the old one couldn't find, and only that
	before = searches.Load()
	if _, err := fillMissingPictures(ctx, db, searcher(true), 10); err != nil {
		t.Fatal(err)
	}
	if n := searches.Load() - before; n != 2 { // its full name, then its last three words
		t.Errorf("brave searched %d times, want 2", n)
	}
}
