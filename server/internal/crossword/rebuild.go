package crossword

import (
	"errors"
	"fmt"
	"slices"
	"strings"
)

// ListedClue is a clue as answer sites list it: its text and the answers given for it
// (usually one), with no grid position or number.
type ListedClue struct {
	Text    string
	Answers []string
}

// maxWidth is the widest grid tried. Minis are 5x5 most days and 7x7 on some Saturdays.
const maxWidth = 9

// Rebuild works out a puzzle's grid from its Across and Down clues, each listed in grid
// order with its answer. Across words fill the rows left to right, top to bottom, with
// black squares between and around them; a layout fits when the Down words it makes are
// exactly the Down list, in order. It fails unless exactly one layout fits.
//
// Every square must belong to an Across word, so a grid with a lone letter between black
// squares in a row can't be rebuilt.
func Rebuild(nytDate string, across, down []ListedClue) (Puzzle, error) {
	if len(across) == 0 || len(down) == 0 {
		return Puzzle{}, errors.New("no clues")
	}
	for _, c := range slices.Concat(across, down) {
		if err := checkAnswers(c); err != nil {
			return Puzzle{}, err
		}
	}

	r := rebuilder{across: across, down: down, downPrefixes: map[string]bool{}}
	for _, c := range down {
		for _, a := range c.Answers {
			for i := 2; i <= len(a); i++ {
				r.downPrefixes[a[:i]] = true
			}
		}
	}
	for width := 2; width <= maxWidth && len(r.found) < 2; width++ {
		r.width = width
		r.place(nil, 0, 0)
	}
	switch len(r.found) {
	case 0:
		return Puzzle{}, errors.New("no grid fits the clues")
	case 1:
	default:
		return Puzzle{}, errors.New("more than one grid fits the clues")
	}

	p := Puzzle{NYTDate: nytDate, Grid: r.found[0]}
	listed := map[Direction][]ListedClue{Across: across, Down: down}
	used := map[Direction]int{}
	for _, e := range p.Entries() {
		p.Clues = append(p.Clues, Clue{e.Direction, e.Number, listed[e.Direction][used[e.Direction]].Text})
		used[e.Direction]++
	}
	return p, p.Validate()
}

func checkAnswers(c ListedClue) error {
	if len(c.Answers) == 0 {
		return fmt.Errorf("no answer for %q", c.Text)
	}
	for _, a := range c.Answers {
		if len(a) < 2 || strings.ContainsFunc(a, func(ch rune) bool { return ch < 'A' || ch > 'Z' }) {
			return fmt.Errorf("answer %q for %q isn't a word of capital letters", a, c.Text)
		}
	}
	return nil
}

type rebuilder struct {
	across, down []ListedClue
	width        int
	// Every start of a Down answer two or more letters long, to prune layouts early
	downPrefixes map[string]bool
	found        [][]string
}

// place puts across word i (and those after it) into the grid, whose finished rows are
// rows. The current row is the last of rows, filled up to col; col is 0 when the next word
// starts a new row.
func (r *rebuilder) place(rows []string, i, col int) {
	if len(r.found) > 1 {
		return
	}
	if i == len(r.across) {
		if rows = r.closeRow(rows); rows != nil {
			r.finish(rows)
		}
		return
	}

	// The next word goes later in this row, after a black square...
	start := 0
	if col > 0 {
		start = col + 1
	}
	for _, answer := range r.across[i].Answers {
		for s := start; s+len(answer) <= r.width; s++ {
			r.place(r.write(rows, col, s, answer), i+1, s+len(answer))
		}
	}
	// ...or this row is done and it starts the next one
	if col > 0 {
		if closed := r.closeRow(rows); closed != nil {
			r.place(closed, i, 0)
		}
	}
}

// write puts a word at column start of the current row (a new row when col is 0), with
// black squares from col up to it.
func (r *rebuilder) write(rows []string, col, start int, word string) []string {
	next := slices.Clone(rows)
	if col == 0 {
		next = append(next, "")
	}
	next[len(next)-1] += strings.Repeat(string(Black), start-col) + word
	return next
}

// closeRow pads the current row out with black squares, or returns nil when the columns
// so far can't lead to Down words.
func (r *rebuilder) closeRow(rows []string) []string {
	next := slices.Clone(rows)
	last := len(next) - 1
	next[last] += strings.Repeat(string(Black), r.width-len(next[last]))
	if !r.columnsFit(next) {
		return nil
	}
	return next
}

// columnsFit checks each column's runs of two or more letters (shorter ones aren't words)
// could still be Down answers: each must start one, even the run still open at the bottom.
// Whether finished runs are whole answers, in order, is left to finish.
func (r *rebuilder) columnsFit(rows []string) bool {
	for c := range r.width {
		for _, run := range strings.Split(column(rows, c), string(Black)) {
			if len(run) >= 2 && !r.downPrefixes[run] {
				return false
			}
		}
	}
	return true
}

// finish keeps a complete layout when its Down words are the Down list, in order.
func (r *rebuilder) finish(rows []string) {
	for c := range r.width {
		if strings.Trim(column(rows, c), string(Black)) == "" {
			return // a column of only black squares: the grid is narrower than this
		}
	}
	var downs []Entry
	for _, e := range (Puzzle{Grid: rows}).Entries() {
		if e.Direction == Down {
			downs = append(downs, e)
		}
	}
	if len(downs) != len(r.down) {
		return
	}
	for i, e := range downs {
		if !slices.Contains(r.down[i].Answers, e.Answer) {
			return
		}
	}
	if !slices.ContainsFunc(r.found, func(grid []string) bool { return slices.Equal(grid, rows) }) {
		r.found = append(r.found, rows)
	}
}

func column(rows []string, c int) string {
	var b strings.Builder
	for _, row := range rows {
		b.WriteByte(row[c])
	}
	return b.String()
}
