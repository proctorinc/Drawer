package crossword

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"drawer-service-backend/internal/ai"
)

// Details tell puzzles apart in the archive. A puzzle comes with only its clues and answers,
// so the AI can write them from those: a short headline, and the theme if the puzzle has one.
// Neither may give away an answer, since they show before you've played.
//
// The AI step is off unless CROSSWORD_AI_TITLES=true (or run by hand: cmd/crossword -describe).
type Details struct {
	Title string `json:"title"`
	Theme string `json:"theme"`
}

const detailsSystem = `You write the headline for one tiny crossword in Late Edition, a newspaper-styled puzzle page where friends race through a small daily crossword.

You get the puzzle's clues with their answers. Reply with:
- title: a headline of 1 to 4 words, in the voice of a witty newspaper sub-editor. If the puzzle has a theme, play on the theme; if not, play on its most fun clues. Lowercase, no ending punctuation.
- theme: if the answers or clues deliberately connect (a holiday, a category, a wordplay gimmick), name the connection in 2 to 5 lowercase words; otherwise an empty string. Most minis have no theme: don't invent one.

No emoji anywhere. Players see both before solving, so they must not give anything away: never use an answer, any part of an answer three letters or longer, or an obvious synonym of one. Hint at the subject, never the words.`

var detailsSchema = map[string]any{
	"type": "object",
	"properties": map[string]any{
		"title": map[string]any{"type": "string"},
		"theme": map[string]any{"type": "string"},
	},
	"required":             []string{"title", "theme"},
	"additionalProperties": false,
}

// detailsTries is how many times Describe asks before giving up on a title without spoilers.
const detailsTries = 3

// Describe asks the AI for a puzzle's details. A title or theme that would give away an
// answer is asked for again, and after a few tries left blank.
func Describe(ctx context.Context, talker ai.Talker, p Puzzle) (Details, error) {
	user := describePrompt(p)
	var d Details
	for range detailsTries {
		raw, err := talker.Talk(ctx, detailsSystem, user, "mini_details", detailsSchema)
		if err != nil {
			return Details{}, err
		}
		if err := json.Unmarshal([]byte(raw), &d); err != nil {
			return Details{}, fmt.Errorf("reading the AI's details: %w", err)
		}
		d = d.tidy()
		if !spoils(d.Title, p) && !spoils(d.Theme, p) {
			return d, nil
		}
	}
	// Still spoiling: blank, but saved as described so the puzzle isn't asked about again
	return Details{}, nil
}

func describePrompt(p Puzzle) string {
	answers := map[string]string{}
	for _, e := range p.Entries() {
		answers[fmt.Sprintf("%d %s", e.Number, e.Direction)] = e.Answer
	}
	var b strings.Builder
	fmt.Fprintf(&b, "The %d×%d mini from %s.\n", p.Width(), p.Height(), p.Day)
	for _, c := range p.Clues {
		fmt.Fprintf(&b, "%d %s: %s → %s\n", c.Number, c.Direction, c.Text, answers[fmt.Sprintf("%d %s", c.Number, c.Direction)])
	}
	return b.String()
}

func (d Details) tidy() Details {
	return Details{
		Title: strings.TrimRight(strings.ToLower(strings.TrimSpace(d.Title)), ".!"),
		Theme: strings.TrimRight(strings.ToLower(strings.TrimSpace(d.Theme)), "."),
	}
}

// spoils reports whether text gives away one of the puzzle's answers: a word of it is an
// answer, or holds an answer of four or more letters.
func spoils(text string, p Puzzle) bool {
	for word := range strings.FieldsSeq(text) {
		word = letters(word)
		if word == "" {
			continue
		}
		for _, e := range p.Entries() {
			if word == e.Answer || (len(e.Answer) >= 4 && strings.Contains(word, e.Answer)) {
				return true
			}
		}
	}
	return false
}

// letters is a word's letters in capitals, as answers are kept.
func letters(word string) string {
	return strings.Map(func(ch rune) rune {
		if ch >= 'A' && ch <= 'Z' {
			return ch
		}
		return -1
	}, strings.ToUpper(word))
}

// SaveDetails stores a puzzle's details, marking it described.
func SaveDetails(ctx context.Context, db *sql.DB, day string, d Details) error {
	_, err := db.ExecContext(ctx,
		`UPDATE crossword_puzzles SET title = ?, theme = ?, described = 1 WHERE day = ?`,
		d.Title, d.Theme, day)
	return err
}

// Described reports whether the AI has already written a puzzle's details.
func Described(ctx context.Context, db *sql.DB, day string) (bool, error) {
	var described bool
	err := db.QueryRowContext(ctx,
		`SELECT described FROM crossword_puzzles WHERE day = ?`, day).Scan(&described)
	return described, err
}

// describeBatch is how many puzzles one DescribeMissing call writes details for at most:
// it runs on the cron tick too, so a backfill is spread over a few ticks.
const describeBatch = 10

// DescribeMissing writes details for puzzles not yet described, newest first,
// a batch at a time. It does nothing without a talker (the AI is off). Puzzles the AI
// fails on are left for the next run and reported in failed.
func DescribeMissing(ctx context.Context, db *sql.DB, talker ai.Talker) (described int, failed, err error) {
	if talker == nil {
		return 0, nil, nil
	}
	rows, err := db.QueryContext(ctx,
		`SELECT day FROM crossword_puzzles WHERE described = 0 ORDER BY day DESC LIMIT ?`, describeBatch)
	if err != nil {
		return 0, nil, err
	}
	var dates []string
	for rows.Next() {
		var date string
		if err := rows.Scan(&date); err != nil {
			rows.Close()
			return 0, nil, err
		}
		dates = append(dates, date)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return 0, nil, err
	}

	var failures []error
	for _, date := range dates {
		p, err := Get(ctx, db, date)
		if err != nil {
			return described, errors.Join(failures...), err
		}
		d, err := Describe(ctx, talker, p)
		if err != nil {
			failures = append(failures, fmt.Errorf("%s: %w", date, err))
			continue
		}
		if err := SaveDetails(ctx, db, date, d); err != nil {
			return described, errors.Join(failures...), err
		}
		described++
	}
	return described, errors.Join(failures...), nil
}
