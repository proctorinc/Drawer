package crossword

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"
)

// standInSource is a source missing some days, which can stand in a year (or more) back:
// it serves that day's puzzle with a source URL naming where it came from.
type standInSource struct {
	missing map[string]bool
	// years back that have nothing either
	missingYears map[int]bool
	asked        []string
}

func (s *standInSource) Fetch(ctx context.Context, day string) (Puzzle, error) {
	return s.FetchYearsBack(ctx, day, 0)
}

func (s *standInSource) FetchYearsBack(_ context.Context, day string, years int) (Puzzle, error) {
	s.asked = append(s.asked, fmt.Sprintf("%s-%d", day, years))
	if (years == 0 && s.missing[day]) || s.missingYears[years] {
		return Puzzle{}, errors.New("404 Not Found")
	}
	t, _ := time.Parse(dateLayout, day)
	published := t.AddDate(0, 0, -sourceLagDays-years*weeksInAYear*7)
	across, down := listedFrom([]string{"AB", "CD"})
	p, err := Rebuild(day, across, down)
	p.SourceURL = "https://source.test/" + published.Format("1-2-06")
	return p, err
}

func TestFillSoonStandsInForAMissingDayFromTheSameWeekday(t *testing.T) {
	db := newSyncTestDB(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	// Tomorrow's is missing from the source
	src := &standInSource{missing: map[string]bool{"2026-12-02": true}}
	if err := RunFillSoon(ctx, db, src, now); err != nil {
		t.Fatal(err)
	}
	p, err := Get(ctx, db, "2026-12-02")
	if err != nil {
		t.Fatal(err)
	}
	// Wed Dec 2: its own source day was Wed Nov 4 2026; a year of weeks back is Wed Nov 5 2025
	if p.SourceURL != "https://source.test/11-5-25" {
		t.Errorf("stand-in from %s, want the same weekday a year back", p.SourceURL)
	}
	for _, day := range []string{"2026-12-01", "2026-12-03"} {
		if p, err := Get(ctx, db, day); err != nil || strings.Contains(p.SourceURL, "-25") {
			t.Errorf("%s: %v %s, want its own puzzle", day, err, p.SourceURL)
		}
	}

	// That stand-in's been played: a later gap needing the same one goes back another year
	src2 := &standInSource{missing: map[string]bool{"2026-12-02": true}}
	dup, _ := src2.FetchYearsBack(ctx, "2026-12-02", 1)
	dup.Day = "2026-12-04"
	if used, err := SourceUsed(ctx, db, dup.SourceURL); err != nil || !used {
		t.Fatalf("source used: %v %v", used, err)
	}
	if _, err := db.Exec(`DELETE FROM crossword_puzzles WHERE day = '2026-12-03'`); err != nil {
		t.Fatal(err)
	}
	src3 := &standInSource{missing: map[string]bool{"2026-12-03": true}, missingYears: map[int]bool{1: true}}
	if err := RunFillSoon(ctx, db, src3, now); err != nil {
		t.Fatal(err)
	}
	if p, _ := Get(ctx, db, "2026-12-03"); !strings.HasSuffix(p.SourceURL, "-24") {
		t.Errorf("Dec 3 with nothing a year back: %s, want two years back", p.SourceURL)
	}
}

func TestWeeklySyncOnlyStandsInForDaysAboutToBePlayed(t *testing.T) {
	db := newSyncTestDB(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	src := &standInSource{missing: map[string]bool{"2026-12-02": true, "2026-12-10": true}}
	if _, _, err := Sync(ctx, db, src, now); err != nil {
		t.Fatal(err)
	}
	if _, err := Get(ctx, db, "2026-12-02"); err != nil {
		t.Errorf("tomorrow: %v, want a stand-in", err)
	}
	// Far enough out that the source may yet post it: left for a later check
	if _, err := Get(ctx, db, "2026-12-10"); err == nil {
		t.Errorf("Dec 10 got a stand-in already")
	}
}

func TestHealthWarnsAdminsOncePerDay(t *testing.T) {
	db := newSyncTestDB(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	src := &standInSource{missing: map[string]bool{"2026-12-03": true}}
	// Everything from yesterday to two weeks out, except the 3rd: one stand-in on the 2nd
	for d := -1; d <= 14; d++ {
		day := DayFor(now.AddDate(0, 0, d))
		if day == "2026-12-03" {
			continue
		}
		years := 0
		if day == "2026-12-02" {
			years = 1
		}
		p, _ := src.FetchYearsBack(ctx, day, years)
		// Saturdays are big, but for Dec 5: small
		if IsSpecial(day) && day != "2026-12-05" {
			p.Grid = []string{"ABCDEF", "BCDEFA", "CDEFAB", "DEFABC", "EFABCD", "FABCDE"}
		}
		if err := Save(ctx, db, p); err != nil {
			t.Fatal(err)
		}
	}

	problems, err := CheckHealth(ctx, db, now, false)
	if err != nil {
		t.Fatal(err)
	}
	all := strings.Join(problems, "\n")
	for _, want := range []string{
		"The puzzle sync is off",
		"No mini for Thu Dec 3",
		"The mini for Wed Dec 2 is a stand-in from 2025-11-05",
		"The mini for Sat Dec 5 is the weekly special but only 2×2",
	} {
		if !strings.Contains(all, want) {
			t.Errorf("problems missing %q:\n%s", want, all)
		}
	}
	// Other Saturdays are fine, and their own puzzles aren't called stand-ins
	if strings.Contains(all, "Dec 12") || strings.Count(all, "stand-in from") != 1 {
		t.Errorf("unexpected problems:\n%s", all)
	}

	sent := 0
	notify := func(p []string) error { sent++; return nil }
	for range 3 {
		if err := RunHealth(ctx, db, now, true, notify); err != nil {
			t.Fatal(err)
		}
	}
	if sent != 1 {
		t.Errorf("warned %d times on one day, want once", sent)
	}
	if err := RunHealth(ctx, db, now.AddDate(0, 0, 1), true, notify); err != nil || sent != 2 {
		t.Errorf("next day: %v, warned %d times, want twice", err, sent)
	}
}

func TestOnlyWholeYearsBackCountAsStandIns(t *testing.T) {
	for _, c := range []struct {
		day, published string
		want           bool
	}{
		{"2026-12-02", "2026-11-04", false}, // its own, four weeks back
		{"2026-12-01", "2026-11-01", false}, // played under the old 30-day lag
		{"2026-12-02", "2025-11-05", true},  // a year of weeks back
		{"2026-12-02", "2024-11-06", true},  // two
		{"2026-12-02", "2025-11-04", false}, // a calendar year back, a different weekday
	} {
		if got := isStandIn(c.day, c.published); got != c.want {
			t.Errorf("isStandIn(%s, %s) = %v, want %v", c.day, c.published, got, c.want)
		}
	}
}

func TestHealthyMinisWarnNobody(t *testing.T) {
	db := newSyncTestDB(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	src := &standInSource{}
	for d := -1; d <= 14; d++ {
		p, _ := src.Fetch(ctx, DayFor(now.AddDate(0, 0, d)))
		if IsSpecial(p.Day) {
			p.Grid = []string{"ABCDEF", "BCDEFA", "CDEFAB", "DEFABC", "EFABCD", "FABCDE"}
		}
		if err := Save(ctx, db, p); err != nil {
			t.Fatal(err)
		}
	}
	if problems, err := CheckHealth(ctx, db, now, true); err != nil || len(problems) != 0 {
		t.Errorf("problems on a healthy week: %v %v", err, problems)
	}
}
