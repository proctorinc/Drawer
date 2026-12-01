package crossword

import "testing"

func TestPlayableIsTodayAndYesterday(t *testing.T) {
	today := "2026-12-01"
	for day, want := range map[string]bool{
		"2026-12-01": true, "2026-11-30": true, "2026-11-29": false, "2026-12-02": false,
	} {
		if got := Playable(day, today); got != want {
			t.Errorf("Playable(%s) = %v, want %v", day, got, want)
		}
	}
	if Yesterday("2026-03-01") != "2026-02-28" {
		t.Errorf("Yesterday across a month: %s", Yesterday("2026-03-01"))
	}
}
