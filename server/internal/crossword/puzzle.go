// Package crossword is the mini crossword: NYT Minis replayed LagDays after they ran,
// scraped from public answer sites by a weekly sync.
package crossword

import (
	"errors"
	"fmt"
	"strings"
	"time"
)

// LagDays is how far behind the NYT the daily mini runs: today plays the NYT Mini from
// this many days ago. A fixed count of days, rather than a calendar month, never skips
// or repeats a puzzle around short months.
const LagDays = 30

// Black marks a black square in a grid row.
const Black = '#'

const dateLayout = time.DateOnly

// NYTDateFor is the NYT date of the puzzle played on the given day.
func NYTDateFor(day time.Time) string {
	return day.AddDate(0, 0, -LagDays).Format(dateLayout)
}

// PlayDayFor is the day a NYT date's puzzle is played here.
func PlayDayFor(nytDate string) (string, error) {
	t, err := time.Parse(dateLayout, nytDate)
	if err != nil {
		return "", err
	}
	return t.AddDate(0, 0, LagDays).Format(dateLayout), nil
}

type Direction string

const (
	Across Direction = "across"
	Down   Direction = "down"
)

type Clue struct {
	Direction Direction `json:"direction"`
	Number    int       `json:"number"`
	Text      string    `json:"text"`
}

// Puzzle is one NYT Mini. Grid holds its rows: an uppercase letter per square, Black
// for a black square.
type Puzzle struct {
	NYTDate   string   `json:"nytDate"`
	Grid      []string `json:"grid"`
	Clues     []Clue   `json:"clues"`
	Author    string   `json:"author"`
	SourceURL string   `json:"sourceUrl"`
}

func (p Puzzle) Height() int { return len(p.Grid) }

func (p Puzzle) Width() int {
	if len(p.Grid) == 0 {
		return 0
	}
	return len(p.Grid[0])
}

func (p Puzzle) open(row, col int) bool {
	return row >= 0 && row < p.Height() && col >= 0 && col < p.Width() && p.Grid[row][col] != Black
}

// Entry is a word in the grid: where its clue's number sits, which way it runs, its answer.
type Entry struct {
	Direction Direction `json:"direction"`
	Number    int       `json:"number"`
	Row       int       `json:"row"`
	Col       int       `json:"col"`
	Answer    string    `json:"answer"`
}

// Entries numbers the grid the standard way, left to right and top to bottom: a square
// gets the next number when an across or down word of two or more letters starts there.
func (p Puzzle) Entries() []Entry {
	var entries []Entry
	number := 0
	for r := range p.Height() {
		for c := range p.Width() {
			if !p.open(r, c) {
				continue
			}
			startsAcross := !p.open(r, c-1) && p.open(r, c+1)
			startsDown := !p.open(r-1, c) && p.open(r+1, c)
			if !startsAcross && !startsDown {
				continue
			}
			number++
			if startsAcross {
				entries = append(entries, Entry{Across, number, r, c, p.word(r, c, 0, 1)})
			}
			if startsDown {
				entries = append(entries, Entry{Down, number, r, c, p.word(r, c, 1, 0)})
			}
		}
	}
	return entries
}

func (p Puzzle) word(r, c, dr, dc int) string {
	var b strings.Builder
	for ; p.open(r, c); r, c = r+dr, c+dc {
		b.WriteByte(p.Grid[r][c])
	}
	return b.String()
}

// Validate checks a scraped puzzle hangs together: a rectangular grid of letters and black
// squares, and exactly one clue for every word the grid's numbering makes.
func (p Puzzle) Validate() error {
	if _, err := time.Parse(dateLayout, p.NYTDate); err != nil {
		return fmt.Errorf("bad date %q", p.NYTDate)
	}
	if p.Height() < 2 || p.Width() < 2 {
		return errors.New("grid too small")
	}
	for i, row := range p.Grid {
		if len(row) != p.Width() {
			return fmt.Errorf("row %d is %d wide, want %d", i, len(row), p.Width())
		}
		for _, ch := range row {
			if ch != Black && (ch < 'A' || ch > 'Z') {
				return fmt.Errorf("row %d has %q", i, ch)
			}
		}
	}

	type key struct {
		dir Direction
		num int
	}
	clues := map[key]bool{}
	for _, c := range p.Clues {
		if strings.TrimSpace(c.Text) == "" {
			return fmt.Errorf("%d %s has no clue", c.Number, c.Direction)
		}
		clues[key{c.Direction, c.Number}] = true
	}
	entries := p.Entries()
	for _, e := range entries {
		if !clues[key{e.Direction, e.Number}] {
			return fmt.Errorf("no clue for %d %s", e.Number, e.Direction)
		}
	}
	if len(clues) != len(entries) || len(p.Clues) != len(entries) {
		return fmt.Errorf("%d clues for %d words", len(p.Clues), len(entries))
	}
	return nil
}
