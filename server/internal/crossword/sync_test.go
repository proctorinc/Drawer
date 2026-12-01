package crossword

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	_ "github.com/mattn/go-sqlite3"
)

func newSyncTestDB(t *testing.T) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1) // every connection to :memory: is its own database
	t.Cleanup(func() { db.Close() })
	schema, err := os.ReadFile("../../migrations/1795133000_mini_crosswords.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(string(schema)); err != nil {
		t.Fatal(err)
	}
	return db
}

// fakeSource serves a 2x2 puzzle for every date except those in fail.
type fakeSource struct {
	fetched []string
	fail    map[string]bool
}

func (f *fakeSource) Fetch(_ context.Context, nytDate string) (Puzzle, error) {
	f.fetched = append(f.fetched, nytDate)
	if f.fail[nytDate] {
		return Puzzle{}, errors.New("site is down")
	}
	across, down := listedFrom([]string{"AB", "CD"})
	return Rebuild(nytDate, across, down)
}

func TestSyncFetchesOnlyMissingDaysInTheWindow(t *testing.T) {
	db := newSyncTestDB(t)
	ctx := context.Background()
	now := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	// Play days Nov 23 .. Dec 14 are NYT dates Oct 24 .. Nov 14
	first, last := "2026-10-24", "2026-11-14"

	stored := &fakeSource{}
	p, _ := stored.Fetch(ctx, "2026-10-30")
	if err := Save(ctx, db, p); err != nil {
		t.Fatal(err)
	}

	src := &fakeSource{fail: map[string]bool{"2026-11-01": true}}
	fetched, failed, err := Sync(ctx, db, src, now)
	if err != nil {
		t.Fatal(err)
	}
	if len(src.fetched) != 21 || src.fetched[0] != first || src.fetched[20] != last {
		t.Errorf("fetched %d dates, %v", len(src.fetched), src.fetched)
	}
	if slices.Contains(src.fetched, "2026-10-30") {
		t.Error("fetched a stored date again")
	}
	if fetched != 20 {
		t.Errorf("saved %d, want 20", fetched)
	}
	if failed == nil || !strings.Contains(failed.Error(), "2026-11-01: site is down") {
		t.Errorf("failed: %v", failed)
	}

	missing, err := Missing(ctx, db, []string{first, "2026-11-01", last})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(missing, []string{"2026-11-01"}) {
		t.Errorf("still missing %v", missing)
	}
}

func TestClaimSyncIsWeekly(t *testing.T) {
	db := newSyncTestDB(t)
	ctx := context.Background()
	id, err := claimSync(ctx, db, syncEvery)
	if err != nil || id == 0 {
		t.Fatalf("first claim: %d, %v", id, err)
	}
	if again, err := claimSync(ctx, db, syncEvery); err != nil || again != 0 {
		t.Errorf("second claim in the week: %d, %v", again, err)
	}
	if err := finishSync(ctx, db, id, 20, "2026-11-01: site is down"); err != nil {
		t.Fatal(err)
	}
	if err := RunWeekly(ctx, db, time.Now()); err != nil {
		t.Errorf("RunWeekly when not due: %v", err)
	}
}
