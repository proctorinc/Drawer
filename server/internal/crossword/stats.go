package crossword

import (
	"context"
	"database/sql"
	"slices"
)

// Stats is how a player's done at Late Edition, for the top of the front page
// (src/mini/types.ts MiniStats).
type Stats struct {
	// Minis finished, and how many of those used no checks
	Solved int `json:"solved"`
	Clean  int `json:"clean"`
	// Days in a row solved, up to today (or yesterday, while today's is still to play),
	// and the longest run ever
	Streak     int `json:"streak"`
	BestStreak int `json:"bestStreak"`
	// Fastest and average finish, in seconds; null before the first
	BestSeconds    *int `json:"bestSeconds"`
	AverageSeconds *int `json:"averageSeconds"`
	// Finishing 1st, 2nd and 3rd among the player and their joined friends, on days at
	// least one friend finished too. A tie shares the place.
	Places [3]int `json:"places"`
}

// GetStats works out a player's stats from every solve up to today.
func GetStats(ctx context.Context, db *sql.DB, userID, today string) (Stats, error) {
	byDay, err := playersByDay(ctx, db, userID, today)
	if err != nil {
		return Stats{}, err
	}
	return statsOf(userID, today, byDay), nil
}

func statsOf(userID, today string, byDay map[string][]PlayerTime) Stats {
	var s Stats
	var days []string
	total := 0
	for day, times := range byDay {
		mine := slices.IndexFunc(times, func(t PlayerTime) bool { return t.User.ID == userID })
		if mine < 0 {
			continue
		}
		solve := times[mine]
		days = append(days, day)
		s.Solved++
		total += solve.Seconds
		if len(solve.Checks) == 0 && !solve.Assisted {
			s.Clean++
		}
		if s.BestSeconds == nil || solve.Seconds < *s.BestSeconds {
			best := solve.Seconds
			s.BestSeconds = &best
		}
		if place := placeOf(times, mine); len(times) > 1 && place <= 3 {
			s.Places[place-1]++
		}
	}
	if s.Solved > 0 {
		average := (total + s.Solved/2) / s.Solved
		s.AverageSeconds = &average
	}
	s.Streak, s.BestStreak = streaks(days, today)
	return s
}

// placeOf is where the i'th of a day's best-first finishes placed: a tie (same time, same
// checks, same help) shares the place, and the next skips past it, as on the standings.
func placeOf(times []PlayerTime, i int) int {
	t := times[i]
	return slices.IndexFunc(times, func(o PlayerTime) bool {
		return o.Seconds == t.Seconds && len(o.Checks) == len(t.Checks) && o.Assisted == t.Assisted
	}) + 1
}

// streaks is the current run of days solved in a row, ending today, or yesterday while
// today's is still open to play, and the longest run.
func streaks(days []string, today string) (current, best int) {
	solved := make(map[string]bool, len(days))
	for _, day := range days {
		solved[day] = true
	}
	slices.Sort(days)
	run := 0
	previous := ""
	for _, day := range days {
		if previous != "" && Yesterday(day) == previous {
			run++
		} else {
			run = 1
		}
		best = max(best, run)
		previous = day
	}
	day := today
	if !solved[day] {
		day = Yesterday(today)
	}
	for solved[day] {
		current++
		day = Yesterday(day)
	}
	return current, best
}
