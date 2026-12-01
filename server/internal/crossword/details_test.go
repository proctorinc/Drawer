package crossword

import (
	"context"
	"errors"
	"strings"
	"testing"
)

// fakeTalker answers each Talk with the next of its replies, and remembers what it was asked.
type fakeTalker struct {
	replies []string
	asked   []string
	err     error
}

func (f *fakeTalker) Talk(_ context.Context, _, user, _ string, _ map[string]any) (string, error) {
	f.asked = append(f.asked, user)
	if f.err != nil {
		return "", f.err
	}
	reply := f.replies[0]
	if len(f.replies) > 1 {
		f.replies = f.replies[1:]
	}
	return reply, nil
}

// A 4x4 with three- and four-letter answers: BAT, OWLS, ERA, ZOOM across
func detailsPuzzle(t *testing.T) Puzzle {
	t.Helper()
	across, down := listedFrom([]string{"BAT#", "OWLS", "#ERA", "ZOOM"})
	p, err := Rebuild("2026-10-31", across, down)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

func TestSpoilsCatchesAnswersButNotInnocentWords(t *testing.T) {
	p := detailsPuzzle(t)
	cases := map[string]bool{
		"night flyers":          false,
		"a bat in the belfry":   true,  // an answer as a word
		"Owls!":                 true,  // case and punctuation don't hide it
		"zooming along":         true,  // holds a four-letter answer
		"camera shy":            false, // ERA is only three letters, so inside a word is fine
		"the era of spooky fun": true,
		"":                      false,
	}
	for text, want := range cases {
		if got := spoils(text, p); got != want {
			t.Errorf("spoils(%q) = %v, want %v", text, got, want)
		}
	}
}

func TestDescribeTidiesAndSendsCluesWithAnswers(t *testing.T) {
	p := detailsPuzzle(t)
	talker := &fakeTalker{replies: []string{`{"title":" Night Shift. ","theme":"Nocturnal Animals.","emoji":"🌙"}`}}
	d, err := Describe(context.Background(), talker, p)
	if err != nil {
		t.Fatal(err)
	}
	want := Details{Title: "night shift", Theme: "nocturnal animals", Emoji: "🌙"}
	if d != want {
		t.Errorf("got %+v, want %+v", d, want)
	}
	if !strings.Contains(talker.asked[0], "→ BAT") {
		t.Errorf("prompt doesn't pair clues with answers:\n%s", talker.asked[0])
	}
}

func TestDescribeAsksAgainForASpoilerThenKeepsOnlyTheEmoji(t *testing.T) {
	p := detailsPuzzle(t)

	retried := &fakeTalker{replies: []string{
		`{"title":"bat signal","theme":"","emoji":"🦇"}`,
		`{"title":"night shift","theme":"","emoji":"🌙"}`,
	}}
	d, err := Describe(context.Background(), retried, p)
	if err != nil {
		t.Fatal(err)
	}
	if d.Title != "night shift" || len(retried.asked) != 2 {
		t.Errorf("got %+v after %d asks, want the second, spoiler-free title", d, len(retried.asked))
	}

	stubborn := &fakeTalker{replies: []string{`{"title":"owls at night","theme":"","emoji":"🦉"}`}}
	d, err = Describe(context.Background(), stubborn, p)
	if err != nil {
		t.Fatal(err)
	}
	if d != (Details{Emoji: "🦉"}) || len(stubborn.asked) != detailsTries {
		t.Errorf("got %+v after %d asks, want only the emoji after %d", d, len(stubborn.asked), detailsTries)
	}
}

func TestDescribeMissingFillsOnlyPuzzlesWithoutDetails(t *testing.T) {
	db := newSyncTestDB(t)
	ctx := context.Background()
	src := &fakeSource{}
	for _, date := range []string{"2026-10-30", "2026-10-31"} {
		p, _ := src.Fetch(ctx, date)
		if err := Save(ctx, db, p); err != nil {
			t.Fatal(err)
		}
	}
	if err := SaveDetails(ctx, db, "2026-10-30", Details{Title: "kept", Emoji: "📰"}); err != nil {
		t.Fatal(err)
	}

	// No AI: nothing happens
	if n, failed, err := DescribeMissing(ctx, db, nil); n != 0 || failed != nil || err != nil {
		t.Fatalf("with no talker: %d, %v, %v", n, failed, err)
	}

	talker := &fakeTalker{replies: []string{`{"title":"letter perfect","theme":"","emoji":"🔤"}`}}
	n, failed, err := DescribeMissing(ctx, db, talker)
	if err != nil || failed != nil || n != 1 {
		t.Fatalf("described %d, failed %v, err %v; want 1", n, failed, err)
	}
	for date, want := range map[string]Details{
		"2026-10-30": {Title: "kept", Emoji: "📰"},
		"2026-10-31": {Title: "letter perfect", Emoji: "🔤"},
	} {
		p, err := Get(ctx, db, date)
		if err != nil {
			t.Fatal(err)
		}
		if p.Details != want {
			t.Errorf("%s: got %+v, want %+v", date, p.Details, want)
		}
	}

	// A failing AI leaves the puzzle for next time and says why
	if err := SaveDetails(ctx, db, "2026-10-31", Details{}); err != nil {
		t.Fatal(err)
	}
	n, failed, err = DescribeMissing(ctx, db, &fakeTalker{err: errors.New("rate limited")})
	if err != nil || n != 0 || failed == nil || !strings.Contains(failed.Error(), "2026-10-31") {
		t.Errorf("described %d, failed %v, err %v; want the day's failure reported", n, failed, err)
	}
}
