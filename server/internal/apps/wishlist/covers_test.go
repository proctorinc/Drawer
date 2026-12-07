package wishlist

import (
	"context"
	"encoding/base64"
	"errors"
	"strings"
	"testing"
)

// A 1×1 PNG, as the browser would send it
const tinyPNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

func TestCovers(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink)})

	if mustGet(t, db, id, "ann").Cover != nil {
		t.Fatal("a new list has no cover")
	}
	// Moving a picture that isn't there
	var bad InvalidError
	if err := SetCover(ctx, db, id, "ann", CoverInput{Y: 30}); !errors.As(err, &bad) {
		t.Fatalf("moving no cover: %v", err)
	}
	// A giver can't change it
	if err := SetCover(ctx, db, id, "bob", CoverInput{Image: tinyPNG}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("a giver setting the cover: %v", err)
	}
	// Not a picture, though it says it is
	notPicture := "data:image/png;base64," + base64.StdEncoding.EncodeToString([]byte("<script>hi</script>"))
	if err := SetCover(ctx, db, id, "ann", CoverInput{Image: notPicture}); !errors.As(err, &bad) {
		t.Fatalf("a script as a cover: %v", err)
	}

	if err := SetCover(ctx, db, id, "ann", CoverInput{Image: tinyPNG, Y: 140}); err != nil {
		t.Fatal(err)
	}
	cover := mustGet(t, db, id, "bob").Cover
	if cover == nil || cover.Y != 100 || !strings.HasPrefix(cover.URL, "/wishlist/covers/") {
		t.Fatalf("givers see the cover, its spot kept in bounds: %+v", cover)
	}
	key := strings.TrimPrefix(cover.URL, "/wishlist/covers/")
	image, kind, err := CoverImage(ctx, db, key)
	if err != nil || kind != "image/png" || len(image) == 0 {
		t.Fatalf("serving it: %q %v", kind, err)
	}

	// Moving it keeps the picture and its link
	if err := SetCover(ctx, db, id, "ann", CoverInput{Y: 20}); err != nil {
		t.Fatal(err)
	}
	if moved := mustGet(t, db, id, "ann").Cover; moved.URL != cover.URL || moved.Y != 20 {
		t.Fatalf("moved: %+v", moved)
	}
	// A new picture gets a new link, and the old one goes
	if err := SetCover(ctx, db, id, "ann", CoverInput{Image: tinyPNG, Y: 50}); err != nil {
		t.Fatal(err)
	}
	if again := mustGet(t, db, id, "ann").Cover; again.URL == cover.URL {
		t.Fatal("a new picture keeps the old link")
	}
	if _, _, err := CoverImage(ctx, db, key); !errors.Is(err, ErrNotFound) {
		t.Fatalf("the old link: %v", err)
	}

	if err := RemoveCover(ctx, db, id, "ann"); err != nil {
		t.Fatal(err)
	}
	if mustGet(t, db, id, "ann").Cover != nil {
		t.Fatal("removed, it's gone")
	}

	// Deleting the list takes its cover with it
	if err := SetCover(ctx, db, id, "ann", CoverInput{Image: tinyPNG}); err != nil {
		t.Fatal(err)
	}
	if err := Delete(ctx, db, id, "ann"); err != nil {
		t.Fatal(err)
	}
	var left int
	if err := db.QueryRow(`SELECT COUNT(*) FROM wishlist_covers`).Scan(&left); err != nil || left != 0 {
		t.Fatalf("covers left after deleting: %d %v", left, err)
	}
}

func TestArt(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink)})

	if art := mustGet(t, db, id, "ann").Art; art != "" {
		t.Fatalf("a new list's background is left to its words: %q", art)
	}
	if err := SetArt(ctx, db, id, "bob", "beach"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("a giver picking the background: %v", err)
	}
	var bad InvalidError
	if err := SetArt(ctx, db, id, "ann", "../../etc"); !errors.As(err, &bad) {
		t.Fatalf("a name that isn't a background's: %v", err)
	}
	if err := SetArt(ctx, db, id, "ann", "lunar-new-year"); err != nil {
		t.Fatal(err)
	}
	if art := mustGet(t, db, id, "bob").Art; art != "lunar-new-year" {
		t.Fatalf("givers see the picked background: %q", art)
	}
	// Changing the list's other settings keeps it
	if err := Change(ctx, db, id, "ann", Update{Settings: settings(KindMe, VisibleFriends)}); err != nil {
		t.Fatal(err)
	}
	if art := mustGet(t, db, id, "ann").Art; art != "lunar-new-year" {
		t.Fatalf("kept through a settings change: %q", art)
	}
	if err := SetArt(ctx, db, id, "ann", ""); err != nil {
		t.Fatal(err)
	}
	if art := mustGet(t, db, id, "ann").Art; art != "" {
		t.Fatalf("back to its words: %q", art)
	}
}
