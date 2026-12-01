package crossword

import (
	"testing"

	"drawer-service-backend/internal/db/models"
)

func finish(id string, seconds int, checks ...int) PlayerTime {
	return PlayerTime{User: models.User{ID: id}, Solve: Solve{Seconds: seconds, Checks: checks}}
}

func TestStatsCountFinishesPlacesAndStreaks(t *testing.T) {
	byDay := map[string][]PlayerTime{
		// Won outright
		"2026-11-27": {finish("me", 30), finish("bo", 40)},
		// Tied for 1st with bo: both get the place
		"2026-11-28": {finish("bo", 45), finish("me", 45)},
		// 3rd, with a check
		"2026-11-29": {finish("bo", 20), finish("cy", 25), finish("me", 50, 12)},
		// Alone: a finish, but no place
		"2026-11-30": {finish("me", 60)},
		// Not played by me
		"2026-11-25": {finish("bo", 10)},
		// An older run of two
		"2026-11-20": {finish("me", 90)},
		"2026-11-21": {finish("me", 100)},
	}
	s := statsOf("me", "2026-12-01", byDay)

	if s.Solved != 6 || s.Clean != 5 {
		t.Errorf("solved %d clean %d, want 6 and 5", s.Solved, s.Clean)
	}
	if s.Places != [3]int{2, 0, 1} {
		t.Errorf("places %v, want two 1sts and a 3rd", s.Places)
	}
	if *s.BestSeconds != 30 || *s.AverageSeconds != 63 {
		t.Errorf("best %d average %d, want 30 and 63", *s.BestSeconds, *s.AverageSeconds)
	}
	// Today's isn't done yet, so the run counts back from yesterday: 27th to 30th
	if s.Streak != 4 || s.BestStreak != 4 {
		t.Errorf("streak %d best %d, want 4 and 4", s.Streak, s.BestStreak)
	}
	// Missing yesterday too breaks it
	if s := statsOf("me", "2026-12-02", byDay); s.Streak != 0 {
		t.Errorf("streak after missing a day: %d, want 0", s.Streak)
	}
	if s := statsOf("me", "2026-12-01", nil); s.Solved != 0 || s.BestSeconds != nil || s.Streak != 0 {
		t.Errorf("no solves: %+v", s)
	}
}
