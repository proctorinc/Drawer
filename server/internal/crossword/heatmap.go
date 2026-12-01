package crossword

import (
	"context"
	"database/sql"
	"encoding/json"
	"slices"
)

// Heatmap is how long players took to get each square of a puzzle, across everyone who
// has solved it (not just friends), for spotting its hard words (src/mini/types.ts
// MiniHeatmap).
//
// A square's time is how long a player paused before its answer went in for good: the
// gap from the last square they settled before it. Raw times on the clock would mostly
// show the order people fill a grid in (the top first); the pause shows where they got
// stuck. Waits holds each square's average, in seconds, null for black squares.
type Heatmap struct {
	Day     string     `json:"day"`
	Solvers int        `json:"solvers"`
	Waits   []*float64 `json:"waits"`
}

// GetHeatmap averages every solve of a puzzle that kept its squares' times.
func GetHeatmap(ctx context.Context, db *sql.DB, day string, cells int) (Heatmap, error) {
	rows, err := db.QueryContext(ctx,
		`SELECT cell_times FROM crossword_solves WHERE day = ? AND cell_times IS NOT NULL`, day)
	if err != nil {
		return Heatmap{}, err
	}
	defer rows.Close()
	var solves [][]*int
	for rows.Next() {
		var raw string
		if err := rows.Scan(&raw); err != nil {
			return Heatmap{}, err
		}
		var times []*int
		if json.Unmarshal([]byte(raw), &times) != nil || len(times) != cells {
			continue // A puzzle re-scraped to another shape since: skip it
		}
		solves = append(solves, times)
	}
	if err := rows.Err(); err != nil {
		return Heatmap{}, err
	}
	return heatmapOf(day, cells, solves), nil
}

// heatmapOf averages each square's wait over the solves.
func heatmapOf(day string, cells int, solves [][]*int) Heatmap {
	sums := make([]float64, cells)
	counts := make([]int, cells)
	for _, times := range solves {
		for cell, wait := range waits(times) {
			sums[cell] += float64(wait)
			counts[cell]++
		}
	}
	h := Heatmap{Day: day, Solvers: len(solves), Waits: make([]*float64, cells)}
	for cell := range cells {
		if counts[cell] > 0 {
			average := sums[cell] / float64(counts[cell])
			h.Waits[cell] = &average
		}
	}
	return h
}

// waits is, for one solve, how long the player paused before each square's answer went
// in: the gap from the square they settled just before it (the first, from the start).
func waits(times []*int) map[int]int {
	var order []int
	for cell, at := range times {
		if at != nil {
			order = append(order, cell)
		}
	}
	slices.SortStableFunc(order, func(a, b int) int { return *times[a] - *times[b] })
	gaps := make(map[int]int, len(order))
	previous := 0
	for _, cell := range order {
		gaps[cell] = *times[cell] - previous
		previous = *times[cell]
	}
	return gaps
}
