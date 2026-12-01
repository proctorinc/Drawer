package crossword

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"
)

// Save stores a puzzle, replacing any earlier copy of that date.
func Save(ctx context.Context, db *sql.DB, p Puzzle) error {
	grid, err := json.Marshal(p.Grid)
	if err != nil {
		return err
	}
	clues, err := json.Marshal(p.Clues)
	if err != nil {
		return err
	}
	_, err = db.ExecContext(ctx, `
		INSERT INTO crossword_puzzles (nyt_date, width, height, grid, clues, author, source_url)
		VALUES (?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (nyt_date) DO UPDATE SET width = excluded.width, height = excluded.height,
			grid = excluded.grid, clues = excluded.clues, author = excluded.author,
			source_url = excluded.source_url`,
		p.NYTDate, p.Width(), p.Height(), string(grid), string(clues), p.Author, p.SourceURL)
	return err
}

// Get loads one puzzle, or sql.ErrNoRows.
func Get(ctx context.Context, db *sql.DB, nytDate string) (Puzzle, error) {
	var p Puzzle
	var grid, clues string
	err := db.QueryRowContext(ctx,
		`SELECT nyt_date, grid, clues, author, source_url FROM crossword_puzzles WHERE nyt_date = ?`,
		nytDate).Scan(&p.NYTDate, &grid, &clues, &p.Author, &p.SourceURL)
	if err != nil {
		return p, err
	}
	if err := json.Unmarshal([]byte(grid), &p.Grid); err != nil {
		return p, err
	}
	return p, json.Unmarshal([]byte(clues), &p.Clues)
}

// Solve is a player's finished puzzle.
type Solve struct {
	Seconds  int       `json:"seconds"`
	Assisted bool      `json:"assisted"`
	SolvedAt time.Time `json:"solvedAt"`
}

// ArchiveDay is a puzzle in the archive, with how the player and their joined friends did on it.
type ArchiveDay struct {
	NYTDate string       `json:"nytDate"`
	Width   int          `json:"width"`
	Height  int          `json:"height"`
	Solve   *Solve       `json:"solve"`
	Players []PlayerTime `json:"players"`
}

// Archive lists every puzzle up to and including the given NYT date, newest first.
func Archive(ctx context.Context, db *sql.DB, userID, upTo string) ([]ArchiveDay, error) {
	players, err := playersByDay(ctx, db, userID, upTo)
	if err != nil {
		return nil, err
	}
	rows, err := db.QueryContext(ctx, `
		SELECT p.nyt_date, p.width, p.height, s.seconds, s.assisted, s.solved_at
		FROM crossword_puzzles p
		LEFT JOIN crossword_solves s ON s.nyt_date = p.nyt_date AND s.user_id = ?
		WHERE p.nyt_date <= ?
		ORDER BY p.nyt_date DESC`, userID, upTo)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	days := []ArchiveDay{}
	for rows.Next() {
		var d ArchiveDay
		var seconds sql.NullInt64
		var assisted sql.NullBool
		var solvedAt sql.NullTime
		if err := rows.Scan(&d.NYTDate, &d.Width, &d.Height, &seconds, &assisted, &solvedAt); err != nil {
			return nil, err
		}
		if seconds.Valid {
			d.Solve = &Solve{int(seconds.Int64), assisted.Bool, solvedAt.Time}
		}
		d.Players = players[d.NYTDate]
		if d.Players == nil {
			d.Players = []PlayerTime{}
		}
		days = append(days, d)
	}
	return days, rows.Err()
}

// GetSolve is the player's solve of a puzzle, or nil before they've finished it.
func GetSolve(ctx context.Context, db *sql.DB, userID, nytDate string) (*Solve, error) {
	var s Solve
	err := db.QueryRowContext(ctx,
		`SELECT seconds, assisted, solved_at FROM crossword_solves WHERE user_id = ? AND nyt_date = ?`,
		userID, nytDate).Scan(&s.Seconds, &s.Assisted, &s.SolvedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &s, nil
}

// SaveSolve records a finished puzzle. The first finish is the one that counts, so a
// replay can't overwrite it.
func SaveSolve(ctx context.Context, db *sql.DB, userID, nytDate string, seconds int, assisted bool) error {
	_, err := db.ExecContext(ctx, `
		INSERT INTO crossword_solves (user_id, nyt_date, seconds, assisted) VALUES (?, ?, ?, ?)
		ON CONFLICT (user_id, nyt_date) DO NOTHING`,
		userID, nytDate, seconds, assisted)
	return err
}

// Missing is which of the given NYT dates have no puzzle yet.
func Missing(ctx context.Context, db *sql.DB, dates []string) ([]string, error) {
	var missing []string
	for _, date := range dates {
		var exists bool
		err := db.QueryRowContext(ctx,
			`SELECT EXISTS (SELECT 1 FROM crossword_puzzles WHERE nyt_date = ?)`, date).Scan(&exists)
		if err != nil {
			return nil, err
		}
		if !exists {
			missing = append(missing, date)
		}
	}
	return missing, nil
}

// claimSync records a sync starting, unless one already ran within the interval. It
// returns the sync's id, or 0 when it's not due.
func claimSync(ctx context.Context, db *sql.DB, every time.Duration) (int64, error) {
	since := time.Now().Add(-every).UTC().Format(time.DateTime)
	res, err := db.ExecContext(ctx, `
		INSERT INTO crossword_syncs (ran_at)
		SELECT CURRENT_TIMESTAMP
		WHERE NOT EXISTS (SELECT 1 FROM crossword_syncs WHERE ran_at > ?)`, since)
	if err != nil {
		return 0, err
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		return 0, err
	}
	return res.LastInsertId()
}

func finishSync(ctx context.Context, db *sql.DB, id int64, fetched int, failed string) error {
	_, err := db.ExecContext(ctx,
		`UPDATE crossword_syncs SET fetched = ?, failed = ? WHERE id = ?`, fetched, failed, id)
	return err
}
