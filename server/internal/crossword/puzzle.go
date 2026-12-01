// Package crossword is the mini crossword: a small daily puzzle, gathered ahead of time by a
// weekly sync and keyed by the day it's played here.
package crossword

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"drawer-service-backend/internal/utils"
)

// Black marks a black square in a grid row.
const Black = '#'

const dateLayout = time.DateOnly

// DayFor is the day of the puzzle played at the given time: its date, YYYY-MM-DD, on the
// same clock as the Daily Doodle's prompt, so the two turn over together.
func DayFor(t time.Time) string {
	return utils.GetFormattedDate(t)
}

// IsSpecial says whether a day's puzzle is the weekly special: the week's big one, usually
// 7×7 rather than 5×5. The source publishes it on Saturdays, and a whole number of weeks'
// lag (see sourceLagDays) keeps it on Saturday here. If the source ever moves it, the
// health check tells the admins (see CheckHealth).
func IsSpecial(day string) bool {
	t, err := time.Parse(dateLayout, day)
	return err == nil && t.Weekday() == time.Saturday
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

// Puzzle is one mini, by the day it's played. Grid holds its rows: an uppercase letter per square, Black
// for a black square.
type Puzzle struct {
	Day       string   `json:"day"`
	Grid      []string `json:"grid"`
	Clues     []Clue   `json:"clues"`
	Author    string   `json:"author"`
	SourceURL string   `json:"sourceUrl"`
	// Written by the AI after the scrape (see Describe); empty until then
	Details
}

func (p Puzzle) Height() int { return len(p.Grid) }

func (p Puzzle) Width() int {
	if len(p.Grid) == 0 {
		return 0
	}
	return len(p.Grid[0])
}

// shapeOf is a grid without its letters, '.' for each white square: safe to show before
// the puzzle's played.
func shapeOf(grid []string) []string {
	shape := make([]string, len(grid))
	for i, row := range grid {
		shape[i] = strings.Map(func(ch rune) rune {
			if ch == Black {
				return Black
			}
			return '.'
		}, row)
	}
	return shape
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
	if _, err := time.Parse(dateLayout, p.Day); err != nil {
		return fmt.Errorf("bad date %q", p.Day)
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
