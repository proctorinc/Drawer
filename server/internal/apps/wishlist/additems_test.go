package wishlist

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestAddItems(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends, SeeNothing)})

	err := AddItems(ctx, db, id, "ann", []ItemInput{
		{Name: "socks", Starred: true},
		{Name: "a cookbook", URL: "example.com/book", Price: "$20"},
	})
	if err != nil {
		t.Fatal(err)
	}
	items := mustGet(t, db, id, "ann").Items
	if len(items) != 2 || items[1].URL != "https://example.com/book" || !items[0].Starred {
		t.Fatalf("added: %+v", items)
	}

	// One bad thing adds none of them
	if err := AddItems(ctx, db, id, "ann", []ItemInput{{Name: "lamp"}, {Name: " "}}); err == nil || !strings.Contains(err.Error(), "Thing 2") {
		t.Errorf("a blank thing in the batch: %v", err)
	}
	if n := len(mustGet(t, db, id, "ann").Items); n != 2 {
		t.Errorf("after a refused batch the list has %d things", n)
	}

	// From a giver, they're suggestions
	if err := AddItems(ctx, db, id, "bo", []ItemInput{{Name: "a kite"}}); err != nil {
		t.Fatal(err)
	}
	for _, it := range mustGet(t, db, id, "ann").Items {
		if it.Name == "a kite" && it.SuggestedBy == nil {
			t.Errorf("bo's kite isn't a suggestion: %+v", it)
		}
	}

	// Someone who can't see the list can't add to it
	if err := AddItems(ctx, db, id, "cy", []ItemInput{{Name: "a hat"}}); err == nil {
		t.Error("cy added to a list he can't see")
	}

	// Not more than the list has room for
	many := make([]ItemInput, maxBatch)
	for i := range many {
		many[i] = ItemInput{Name: "thing"}
	}
	for range maxItems / maxBatch {
		_ = AddItems(ctx, db, id, "ann", many)
	}
	if err := AddItems(ctx, db, id, "ann", many); err == nil {
		t.Error("a full list took more")
	}
	if n := len(mustGet(t, db, id, "ann").Items); n > maxItems {
		t.Errorf("list has %d things, over %d", n, maxItems)
	}
}

func TestImageSearch(t *testing.T) {
	var gotQuery, gotToken string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotQuery = r.URL.Query().Get("q")
		gotToken = r.Header.Get("X-Subscription-Token")
		switch r.URL.Path {
		case "/brave":
			_ = json.NewEncoder(w).Encode(map[string]any{"results": []any{
				map[string]any{"thumbnail": map[string]any{"src": "https://imgs.example.com/1.jpg"}},
				map[string]any{"thumbnail": map[string]any{"src": "http://insecure.example.com/2.jpg"}},
				map[string]any{"thumbnail": map[string]any{"src": ""}, "properties": map[string]any{"url": "https://shop.example.com/3.jpg"}},
				map[string]any{"thumbnail": map[string]any{"src": "https://imgs.example.com/1.jpg"}},
			}})
		case "/products":
			_ = json.NewEncoder(w).Encode(map[string]any{"code": "OK", "items": []any{
				// An accessory for the thing, not the thing: left out
				map[string]any{"title": "Silicone case compatible with wool socks", "images": []string{"https://shop.example.com/case.jpg"}},
				// Barely the thing: left out
				map[string]any{"title": "Wool blanket", "images": []string{"https://shop.example.com/blanket.jpg"}},
				map[string]any{"title": "Cozy Wool Socks, 3 pairs", "images": []string{"http://insecure.example.com/socks.jpg", "https://shop.example.com/socks.jpg"}},
				map[string]any{"title": "Socks", "images": []string{"https://shop.example.com/plain.jpg"}},
			}})
		default:
			http.Error(w, "nope", http.StatusInternalServerError)
		}
	}))
	defer server.Close()

	newSearcher := func(key string) *imageSearcher {
		s := newImageSearcher(server.Client())
		s.braveKey, s.braveURL, s.productURL = key, server.URL+"/brave", server.URL+"/products"
		return s
	}
	ctx := context.Background()

	images, err := newSearcher("k").Search(ctx, "  dinosaur\n pajamas ")
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"https://imgs.example.com/1.jpg", "https://shop.example.com/3.jpg"}; strings.Join(images, " ") != strings.Join(want, " ") {
		t.Errorf("brave images: %v", images)
	}
	if gotQuery != "dinosaur pajamas" || gotToken != "k" {
		t.Errorf("brave asked for %q with token %q", gotQuery, gotToken)
	}

	// Products whose names match best come first; accessories and poor matches don't come
	gap := productSearchGap
	productSearchGap = time.Hour
	defer func() { productSearchGap = gap }()
	products := newSearcher("")
	images, _ = products.Search(ctx, "wool socks")
	if want := []string{"https://shop.example.com/socks.jpg", "https://shop.example.com/plain.jpg"}; strings.Join(images, " ") != strings.Join(want, " ") {
		t.Errorf("product images: %v", images)
	}
	// Asked again straight away: the product search is paced, so a new question waits its
	// turn (empty now) while one it's already answered comes from memory
	if images, _ := products.Search(ctx, "wool"); len(images) != 0 {
		t.Errorf("a search too soon went through: %v", images)
	}
	if images, _ := products.Search(ctx, "Wool  socks"); len(images) != 2 {
		t.Errorf("a repeated search wasn't remembered: %v", images)
	}

	// A search that fails is just no pictures
	broken := newSearcher("")
	broken.productURL = server.URL + "/down"
	if images, err := broken.Search(ctx, "socks"); err != nil || len(images) != 0 {
		t.Errorf("failed search: %v, %v", images, err)
	}
	if _, err := broken.Search(ctx, "   "); err == nil {
		t.Error("an empty search went through")
	}
	if q := cleanQuery(strings.Repeat("é", 200)); len([]rune(q)) != imageMaxQuery {
		t.Errorf("long query kept %d runes", len([]rune(q)))
	}
}

func TestImageSearchShortensLongNames(t *testing.T) {
	var asked []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query().Get("q")
		asked = append(asked, q)
		results := []any{}
		if q == "flash 22 pack" {
			results = append(results, map[string]any{"thumbnail": map[string]any{"src": "https://example.com/pack.jpg"}})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"results": results})
	}))
	defer server.Close()
	s := newImageSearcher(server.Client())
	s.braveKey, s.braveURL = "k", server.URL
	images, _ := s.Search(context.Background(), "rei co op flash 22 pack")
	if len(images) != 1 || strings.Join(asked, "|") != "rei co op flash 22 pack|flash 22 pack" {
		t.Errorf("got %v after asking %v", images, asked)
	}
}
