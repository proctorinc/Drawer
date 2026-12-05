package wishlist

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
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
		case "/openverse":
			_ = json.NewEncoder(w).Encode(map[string]any{"results": []any{
				map[string]any{"url": "https://flickr.example.com/big.jpg", "thumbnail": "https://api.example.com/thumb/1"},
				map[string]any{"url": "https://flickr.example.com/big2.jpg"},
			}})
		default:
			http.Error(w, "nope", http.StatusInternalServerError)
		}
	}))
	defer server.Close()

	newSearcher := func(key string) *imageSearcher {
		s := newImageSearcher(server.Client())
		s.braveKey, s.braveURL, s.openverseURL = key, server.URL+"/brave", server.URL+"/openverse"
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

	images, _ = newSearcher("").Search(ctx, "socks")
	if want := []string{"https://api.example.com/thumb/1", "https://flickr.example.com/big2.jpg"}; strings.Join(images, " ") != strings.Join(want, " ") {
		t.Errorf("openverse images: %v", images)
	}

	// A search that fails is just no pictures
	broken := newSearcher("")
	broken.openverseURL = server.URL + "/down"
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
			results = append(results, map[string]any{"thumbnail": "https://example.com/pack.jpg"})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"results": results})
	}))
	defer server.Close()
	s := newImageSearcher(server.Client())
	s.braveKey, s.openverseURL = "", server.URL
	images, _ := s.Search(context.Background(), "rei co op flash 22 pack")
	if len(images) != 1 || strings.Join(asked, "|") != "rei co op flash 22 pack|flash 22 pack" {
		t.Errorf("got %v after asking %v", images, asked)
	}
}
