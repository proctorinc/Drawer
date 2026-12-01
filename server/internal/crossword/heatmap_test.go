package crossword

import (
	"fmt"
	"testing"
)

func at(seconds ...int) []*int {
	times := make([]*int, len(seconds))
	for i, s := range seconds {
		if s >= 0 {
			times[i] = &s
		}
	}
	return times
}

func TestWaitsAreThePausesBeforeEachSquare(t *testing.T) {
	// Squares settled at 0:04, 0:06, 0:20 and 0:21; the black one (-1) has none. Filled in
	// out of grid order, so each wait is from the square settled just before it in time.
	got := waits(at(20, 4, -1, 6, 21))
	want := map[int]int{1: 4, 3: 2, 0: 14, 4: 1}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("waits %v, want %v", got, want)
	}
}

func TestHeatmapAveragesEachSquareAcrossSolves(t *testing.T) {
	h := heatmapOf("2026-12-01", 3, [][]*int{at(2, 10, -1), at(4, 6, -1)})
	if h.Solvers != 2 || h.Waits[2] != nil {
		t.Fatalf("heatmap %+v", h)
	}
	// Square 0: waits of 2 and 4. Square 1: 8 and 2.
	if *h.Waits[0] != 3 || *h.Waits[1] != 5 {
		t.Errorf("waits %v %v, want 3 and 5", *h.Waits[0], *h.Waits[1])
	}
	if empty := heatmapOf("2026-12-01", 2, nil); empty.Solvers != 0 || empty.Waits[0] != nil {
		t.Errorf("no solves: %+v", empty)
	}
}
