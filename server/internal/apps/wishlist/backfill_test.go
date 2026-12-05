package wishlist

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// The product search's pacing, short enough for tests to wait out
func init() { productSearchGap = 20 * time.Millisecond }

// fakeProducts is a product search: every name finds a product of that name with one
// photo, except names with "nobody" in them, which find nothing. down makes it busy.
type fakeProducts struct {
	server   *httptest.Server
	searches atomic.Int32
	down     atomic.Bool
}

func newFakeProducts(t *testing.T) *fakeProducts {
	f := &fakeProducts{}
	f.server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.searches.Add(1)
		if f.down.Load() {
			_ = json.NewEncoder(w).Encode(map[string]any{"code": "TOO_FAST"})
			return
		}
		q := r.URL.Query().Get("s")
		if q == "" {
			q = r.URL.Query().Get("q")
		}
		// UPCitemdb answers a search that matches nothing with a 404
		if strings.Contains(q, "nobody") && r.URL.Path == "/products" {
			w.WriteHeader(http.StatusNotFound)
			_ = json.NewEncoder(w).Encode(map[string]any{"code": "NOT_FOUND", "message": "Cannot find items match the query."})
			return
		}
		items, results := []any{}, []any{}
		if !strings.Contains(q, "nobody") {
			slug := strings.ReplaceAll(q, " ", "-")
			items = append(items, map[string]any{"title": q, "images": []string{"https://shop.example.com" + r.URL.Path + "/" + slug + ".jpg"}})
			results = append(results, map[string]any{"thumbnail": map[string]any{"src": "https://imgs.example.com/" + slug + ".jpg"}})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"code": "OK", "items": items, "results": results})
	}))
	t.Cleanup(f.server.Close)
	return f
}

func (f *fakeProducts) searcher(brave bool) *imageSearcher {
	s := newImageSearcher(f.server.Client())
	s.productURL, s.braveURL = f.server.URL+"/products", f.server.URL+"/brave"
	if brave {
		s.braveKey = "k"
	}
	return s
}

// unpaced lets s's next product search go now, whatever its pacing says
func unpaced(s *imageSearcher) *imageSearcher {
	s.mu.Lock()
	s.nextProduct = s.nextProduct.AddDate(-1, 0, 0)
	s.mu.Unlock()
	return s
}

func pictureOf(t *testing.T, db *sql.DB, name string) string {
	t.Helper()
	var img string
	if err := db.QueryRowContext(context.Background(), `SELECT image_url FROM wishlist_items WHERE name = ?`, name).Scan(&img); err != nil {
		t.Fatal(err)
	}
	return img
}

func TestFillMissingPictures(t *testing.T) {
	fake := newFakeProducts(t)
	ctx := context.Background()
	db := newDB(t)
	mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), Items: []ItemInput{
		{Name: "dinosaur pajamas"},
		{Name: "a lamp", Image: "https://shop.example.com/lamp.jpg"},
		{Name: "a thing nobody sells"},
		{Name: "cozy socks"},
	}})
	// A fresh searcher each pass, so its first search needn't wait
	fill := func(s *imageSearcher, limit int) (int, error) {
		return fillMissingPictures(ctx, db, s, limit)
	}

	// The search is busy: nothing is filled, nothing is marked searched, and the tick
	// stops quietly to try again later
	fake.down.Store(true)
	if filled, err := fill(fake.searcher(false), 10); err != nil || filled != 0 {
		t.Errorf("busy search: filled %d, %v", filled, err)
	}
	if n := fake.searches.Load(); n != 1 {
		t.Errorf("kept searching while busy: %d searches", n)
	}
	fake.down.Store(false)

	// One at a time, in the order they were added
	if filled, err := fill(fake.searcher(false), 1); err != nil || filled != 1 {
		t.Fatalf("filled %d, %v", filled, err)
	}
	if got := pictureOf(t, db, "dinosaur pajamas"); got != "https://shop.example.com/products/dinosaur-pajamas.jpg" {
		t.Errorf("pajamas got %q", got)
	}
	if got := pictureOf(t, db, "a lamp"); got != "https://shop.example.com/lamp.jpg" {
		t.Errorf("a picture it already had changed to %q", got)
	}
	// The other two, each waiting its turn after the first: one finds nothing
	if filled, _ := fill(fake.searcher(false), 10); filled != 1 || pictureOf(t, db, "cozy socks") == "" {
		t.Errorf("the rest: filled %d, socks %q", filled, pictureOf(t, db, "cozy socks"))
	}

	// Each thing is searched once per provider: a second pass asks nothing
	before := fake.searches.Load()
	if filled, _ := fill(fake.searcher(false), 10); filled != 0 || fake.searches.Load() != before {
		t.Errorf("searched again: filled %d, %d more searches", filled, fake.searches.Load()-before)
	}

	// Someone takes a found picture off: it isn't put back
	if _, err := db.ExecContext(ctx, `UPDATE wishlist_items SET image_url = '' WHERE name = 'dinosaur pajamas'`); err != nil {
		t.Fatal(err)
	}
	if filled, _ := fill(fake.searcher(false), 10); filled != 0 || pictureOf(t, db, "dinosaur pajamas") != "" {
		t.Error("a picture someone took off came back")
	}

	// A new provider tries again what the old one couldn't find, and only that
	before = fake.searches.Load()
	if filled, err := fill(fake.searcher(true), 10); err != nil || filled != 0 {
		t.Fatalf("brave filled %d, %v (nobody sells it there either)", filled, err)
	}
	if n := fake.searches.Load() - before; n != 2 { // its full name, then its last three words
		t.Errorf("brave searched %d times, want 2", n)
	}
}

func TestPictureOnRename(t *testing.T) {
	fake := newFakeProducts(t)
	searcher := fake.searcher(false)
	editSearcher = func() *imageSearcher { return unpaced(searcher) }
	t.Cleanup(func() { editSearcher = sharedImageSearcher })

	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), Items: []ItemInput{
		{Name: "socks"},
		{Name: "kettle", URL: "https://shop.example.com/kettle", Image: "https://shop.example.com/kettle.jpg"},
		{Name: "mug", Image: "https://shop.example.com/mug.jpg"},
	}})
	var socks, kettle, mug int64
	for _, it := range mustGet(t, db, id, "ann").Items {
		switch it.Name {
		case "socks":
			socks = it.ID
		case "kettle":
			kettle = it.ID
		case "mug":
			mug = it.ID
		}
	}
	edit := func(itemID int64, in ItemInput) {
		t.Helper()
		if err := EditItem(ctx, db, id, itemID, "ann", in); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := fillMissingPictures(ctx, db, unpaced(searcher), 10); err != nil {
		t.Fatal(err)
	}

	// A found picture follows the name
	edit(socks, ItemInput{Name: "wool socks", Image: pictureOf(t, db, "socks")})
	if got := pictureOf(t, db, "wool socks"); got != "https://shop.example.com/products/wool-socks.jpg" {
		t.Errorf("renamed socks got %q", got)
	}
	// Renamed to something nobody sells: the old picture no longer fits, so it goes
	edit(socks, ItemInput{Name: "socks nobody sells", Image: pictureOf(t, db, "wool socks")})
	if got := pictureOf(t, db, "socks nobody sells"); got != "" {
		t.Errorf("an unfindable rename kept %q", got)
	}
	// Only a change of name counts
	before := fake.searches.Load()
	edit(socks, ItemInput{Name: "Socks  Nobody Sells"})
	if fake.searches.Load() != before {
		t.Error("searched without a change of name")
	}

	// A shop's own picture stays through a rename
	edit(kettle, ItemInput{Name: "gooseneck kettle", URL: "https://shop.example.com/kettle", Image: "https://shop.example.com/kettle.jpg"})
	if got := pictureOf(t, db, "gooseneck kettle"); got != "https://shop.example.com/kettle.jpg" {
		t.Errorf("shop picture became %q", got)
	}

	// A picture someone takes off themselves is theirs: the backfill leaves it be
	edit(mug, ItemInput{Name: "mug"})
	if filled, _ := fillMissingPictures(ctx, db, unpaced(fake.searcher(false)), 10); filled != 0 || pictureOf(t, db, "mug") != "" {
		t.Error("a picture someone took off came back")
	}
}

func TestProductMatch(t *testing.T) {
	for _, c := range []struct {
		q, title string
		good     bool
	}{
		{"Yoto Mini Player", "Yoto Mini 2024 Edition Kids Audio Player", true},
		{"Yoto Mini Player", "Hard Case Compatible with Yoto Mini Player", false},
		{"dinosaur pajamas", "Carter's 2-Pc. Dinosaur Pajama Set", true},
		{"dinosaur pajamas", "Dinosaur Lamp", false},
		{"phone case", "Clear Phone Case", true},
		{"cozy socks", "Women's Crew Socks, 6 Pairs", true},
		{"cozy socks", "Cozy Blanket", false},
	} {
		if good := productMatch(c.q, c.title) >= productMinMatch; good != c.good {
			t.Errorf("%q for %q: %v (%.2f)", c.title, c.q, good, productMatch(c.q, c.title))
		}
	}
}

// Things added from the sheet with their picture settled there aren't searched again
func TestFillSkipsPicturesChosenInSheet(t *testing.T) {
	fake := newFakeProducts(t)
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends)})
	if err := AddItems(ctx, db, id, "ann", []ItemInput{
		{Name: "no picture, picked in the sheet", PictureChosen: true},
		{Name: "a search picture", Image: "https://imgs.example.com/x.jpg", PictureChosen: true},
		{Name: "typed, never looked up"},
	}); err != nil {
		t.Fatal(err)
	}
	if filled, err := fillMissingPictures(ctx, db, fake.searcher(true), 10); err != nil || filled != 1 {
		t.Errorf("filled %d, %v", filled, err)
	}
	if n := fake.searches.Load(); n != 1 {
		t.Errorf("%d searches, want only the one never looked up", n)
	}
	if got := pictureOf(t, db, "no picture, picked in the sheet"); got != "" {
		t.Errorf("a picture was put on a thing added with none: %q", got)
	}
	// A search picture picked in the sheet is the search's: renaming it finds another
	var found int
	if err := db.QueryRowContext(ctx, `SELECT s.found FROM wishlist_image_searches s JOIN wishlist_items i ON i.id = s.item_id WHERE i.name = 'a search picture'`).Scan(&found); err != nil || found != searchedFound {
		t.Errorf("search picture recorded as %d, %v", found, err)
	}
}
