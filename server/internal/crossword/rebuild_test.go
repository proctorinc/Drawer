package crossword

import (
	"fmt"
	"slices"
	"strings"
	"testing"
)

// listedFrom lists a grid's clues the way answer sites do: in grid order, no numbers.
// Each clue's text names its number and answer so tests can check where it landed.
func listedFrom(grid []string) (across, down []ListedClue) {
	for _, e := range (Puzzle{Grid: grid}).Entries() {
		c := ListedClue{Text: clueText(e), Answers: []string{e.Answer}}
		if e.Direction == Across {
			across = append(across, c)
		} else {
			down = append(down, c)
		}
	}
	return across, down
}

func clueText(e Entry) string { return fmt.Sprintf("%d %s: %s", e.Number, e.Direction, e.Answer) }

func TestRebuildRealShapedGrids(t *testing.T) {
	grids := map[string][]string{
		"5x5 open": {
			"HEART",
			"EMBER",
			"ABUSE",
			"RERUN",
			"DRYER",
		},
		"5x5 black corners": {
			"##SPA",
			"#CRAM",
			"PLOVE",
			"ROVE#",
			"ARE##",
		},
		"4x4 one black each corner": {
			"#BAT",
			"OREO",
			"PATS",
			"SNE#",
		},
		"7x7 blacks in the middle": {
			"MASTERS",
			"ORE#ARE",
			"TEN#NET",
			"HAMSTER",
			"SPA#ALE",
			"AIR#ROE",
			"YES#YES",
		},
		"5 rows by 6 columns": {
			"#CABIN",
			"STOLEN",
			"PARADE",
			"ARMORS",
			"STEER#",
		},
		"6 rows by 5 columns": {
			"CRAB#",
			"LOGIC",
			"AMINO",
			"SANER",
			"SNARE",
			"#SPED",
		},
		"black square mid-row, lone letter down a column": {
			"AB#CD",
			"EFGHI",
			"JK#LM",
		},
	}
	for name, grid := range grids {
		t.Run(name, func(t *testing.T) {
			across, down := listedFrom(grid)
			p, err := Rebuild("2026-10-30", across, down)
			if err != nil {
				t.Fatal(err)
			}
			if !slices.Equal(p.Grid, grid) {
				t.Fatalf("got grid\n%s\nwant\n%s", strings.Join(p.Grid, "\n"), strings.Join(grid, "\n"))
			}
			for i, e := range p.Entries() {
				if p.Clues[i].Text != clueText(e) {
					t.Errorf("clue %d %s is %q, want %q", e.Number, e.Direction, p.Clues[i].Text, clueText(e))
				}
			}
		})
	}
}

func TestRebuildPicksTheCandidateAnswerThatFits(t *testing.T) {
	across := []ListedClue{{"a1", []string{"ABC"}}, {"a2", []string{"DXF", "DEF"}}}
	down := []ListedClue{{"d1", []string{"AD"}}, {"d2", []string{"BE", "BQ"}}, {"d3", []string{"CF"}}}
	p, err := Rebuild("2026-10-30", across, down)
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"ABC", "DEF"}; !slices.Equal(p.Grid, want) {
		t.Errorf("got %v, want %v", p.Grid, want)
	}
}

func TestRebuildFailures(t *testing.T) {
	across5, down5 := listedFrom([]string{"HEART", "EMBER", "ABUSE", "RERUN", "DRYER"})
	swapped := slices.Clone(down5)
	swapped[0], swapped[1] = swapped[1], swapped[0]

	cases := []struct {
		name         string
		across, down []ListedClue
		want         string
	}{
		{"no clues", nil, down5, "no clues"},
		{"down list out of order", across5, swapped, "no grid fits"},
		{"down list one short", across5, down5[:4], "no grid fits"},
		{
			"two candidate answers both fit",
			[]ListedClue{{"a1", []string{"AB"}}, {"a2", []string{"CD", "CE"}}},
			[]ListedClue{{"d1", []string{"AC"}}, {"d2", []string{"BD", "BE"}}},
			"more than one grid",
		},
		{"clue without an answer", []ListedClue{{"a1", nil}}, down5, "no answer"},
		{"answer with a digit", []ListedClue{{"a1", []string{"B4T"}}}, down5, "capital letters"},
		{"one-letter answer", []ListedClue{{"a1", []string{"A"}}}, down5, "capital letters"},
		{
			// A#B / CDE / F#G: A, B, F and G are in no Across word
			"letter outside every Across word",
			[]ListedClue{{"a1", []string{"CDE"}}},
			[]ListedClue{{"d1", []string{"ACF"}}, {"d2", []string{"BEG"}}},
			"no grid fits",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := Rebuild("2026-10-30", tc.across, tc.down)
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Errorf("got error %v, want one saying %q", err, tc.want)
			}
		})
	}
}
