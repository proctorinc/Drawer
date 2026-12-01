package crossword

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"

	"drawer-service-backend/internal/db/models"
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
		INSERT INTO crossword_puzzles (day, width, height, grid, clues, author, source_url)
		VALUES (?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (day) DO UPDATE SET width = excluded.width, height = excluded.height,
			grid = excluded.grid, clues = excluded.clues, author = excluded.author,
			source_url = excluded.source_url`,
		p.Day, p.Width(), p.Height(), string(grid), string(clues), p.Author, p.SourceURL)
	return err
}

// Get loads one puzzle, or sql.ErrNoRows.
func Get(ctx context.Context, db *sql.DB, day string) (Puzzle, error) {
	var p Puzzle
	var grid, clues string
	err := db.QueryRowContext(ctx,
		`SELECT day, grid, clues, author, source_url, title, theme FROM crossword_puzzles WHERE day = ?`,
		day).Scan(&p.Day, &grid, &clues, &p.Author, &p.SourceURL, &p.Title, &p.Theme)
	if err != nil {
		return p, err
	}
	if err := json.Unmarshal([]byte(grid), &p.Grid); err != nil {
		return p, err
	}
	return p, json.Unmarshal([]byte(clues), &p.Clues)
}

// MaxChecks is how many puzzle checks a solve gets. There's no other help.
const MaxChecks = 3

// Solve is a player's finished puzzle.
type Solve struct {
	Seconds int `json:"seconds"`
	// Checks is the second on the clock at each puzzle check used, in order: none is perfect.
	Checks []int `json:"checks"`
	// Assisted marks a solve from before checks were limited, when it had unlimited help.
	Assisted bool      `json:"assisted"`
	SolvedAt time.Time `json:"solvedAt"`
}

// parseChecks reads the checks column: a JSON array of seconds, never nil.
func parseChecks(column sql.NullString) []int {
	checks := []int{}
	if column.Valid {
		_ = json.Unmarshal([]byte(column.String), &checks)
	}
	if checks == nil {
		checks = []int{}
	}
	return checks
}

// ArchiveDay is a puzzle in the archive, with how the player and their joined friends did on it.
type ArchiveDay struct {
	Day     string `json:"day"`
	Special bool   `json:"special"`
	Width   int    `json:"width"`
	Height  int    `json:"height"`
	// The grid's black squares, for its thumbnail (see shapeOf)
	Shape []string `json:"shape"`
	Details
	Solve *Solve `json:"solve"`
	// The player and their joined friends who finished it, best first: only once the
	// player has finished it too. Until then it's empty, and Finished has who's done.
	Players []PlayerTime `json:"players"`
	// Before the player's finished: who has, by username, with no times or order
	Finished []models.User `json:"finished"`
	// Still open to play: today's or yesterday's. Once it's over, its times are open to all.
	Playable bool `json:"playable"`
}

// Archive lists every puzzle up to and including the given day, newest first.
//
// It starts the day before from, so a player isn't shown days that were over before they
// joined (from is the day they joined); any day they did solve still shows.
func Archive(ctx context.Context, db *sql.DB, userID, upTo, from string) ([]ArchiveDay, error) {
	players, err := playersByDay(ctx, db, userID, upTo)
	if err != nil {
		return nil, err
	}
	rows, err := db.QueryContext(ctx, `
		SELECT p.day, p.width, p.height, p.grid, p.title, p.theme, s.seconds, s.checks, s.assisted, s.solved_at
		FROM crossword_puzzles p
		LEFT JOIN crossword_solves s ON s.day = p.day AND s.user_id = ?
		WHERE p.day <= ? AND (p.day >= ? OR s.seconds IS NOT NULL)
		ORDER BY p.day DESC`, userID, upTo, Yesterday(from))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	days := []ArchiveDay{}
	for rows.Next() {
		var d ArchiveDay
		var grid string
		var seconds sql.NullInt64
		var checks sql.NullString
		var assisted sql.NullBool
		var solvedAt sql.NullTime
		if err := rows.Scan(&d.Day, &d.Width, &d.Height, &grid, &d.Title, &d.Theme, &seconds, &checks, &assisted, &solvedAt); err != nil {
			return nil, err
		}
		var rowsOfGrid []string
		if err := json.Unmarshal([]byte(grid), &rowsOfGrid); err != nil {
			return nil, err
		}
		d.Shape = shapeOf(rowsOfGrid)
		d.Special = IsSpecial(d.Day)
		if seconds.Valid {
			d.Solve = &Solve{int(seconds.Int64), parseChecks(checks), assisted.Bool, solvedAt.Time}
		}
		d.Players = players[d.Day]
		if d.Players == nil {
			d.Players = []PlayerTime{}
		}
		d.Finished = []models.User{}
		d.Playable = Playable(d.Day, upTo)
		if d.Solve == nil && d.Playable {
			// No peeking at times or order before you've finished it yourself
			d.Finished = finishedByName(d.Players)
			d.Players = []PlayerTime{}
		}
		days = append(days, d)
	}
	return days, rows.Err()
}

// GetSolve is the player's solve of a puzzle, or nil before they've finished it.
func GetSolve(ctx context.Context, db *sql.DB, userID, day string) (*Solve, error) {
	var s Solve
	var checks sql.NullString
	err := db.QueryRowContext(ctx,
		`SELECT seconds, checks, assisted, solved_at FROM crossword_solves WHERE user_id = ? AND day = ?`,
		userID, day).Scan(&s.Seconds, &checks, &s.Assisted, &s.SolvedAt)
	s.Checks = parseChecks(checks)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &s, nil
}

// SaveSolve records a finished puzzle and when its checks were used (see Solve.Checks),
// and answers with the solve that stands. The first finish is the one that counts, so a
// replay can't overwrite it: its answer is the earlier solve.
//
// cellTimes is when each square's answer went in (nil when the client didn't keep them).
func SaveSolve(ctx context.Context, db *sql.DB, userID, day string, seconds int, checks []int, cellTimes []*int) (*Solve, error) {
	if checks == nil {
		checks = []int{}
	}
	encoded, err := json.Marshal(checks)
	if err != nil {
		return nil, err
	}
	var times sql.NullString
	if cellTimes != nil {
		raw, err := json.Marshal(cellTimes)
		if err != nil {
			return nil, err
		}
		times = sql.NullString{String: string(raw), Valid: true}
	}
	// One round trip: the insert hands back the new row; a replay finds none and falls
	// back to reading the earlier one
	var s Solve
	var stored sql.NullString
	err = db.QueryRowContext(ctx, `
		INSERT INTO crossword_solves (user_id, day, seconds, checks, cell_times) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT (user_id, day) DO NOTHING
		RETURNING seconds, checks, assisted, solved_at`,
		userID, day, seconds, string(encoded), times).Scan(&s.Seconds, &stored, &s.Assisted, &s.SolvedAt)
	if err == sql.ErrNoRows {
		return GetSolve(ctx, db, userID, day)
	}
	if err != nil {
		return nil, err
	}
	s.Checks = parseChecks(stored)
	return &s, nil
}

// SourceUsed says whether a puzzle from this source page is already some day's mini.
func SourceUsed(ctx context.Context, db *sql.DB, sourceURL string) (bool, error) {
	var used bool
	err := db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM crossword_puzzles WHERE source_url = ? AND source_url != '')`,
		sourceURL).Scan(&used)
	return used, err
}

// Missing is which of the given days have no puzzle yet, in the order given. It asks in one
// query: the sync and health checks ask about weeks of days at a time.
func Missing(ctx context.Context, db *sql.DB, dates []string) ([]string, error) {
	if len(dates) == 0 {
		return nil, nil
	}
	encoded, err := json.Marshal(dates)
	if err != nil {
		return nil, err
	}
	rows, err := db.QueryContext(ctx, `
		SELECT d.value FROM json_each(?) d
		WHERE NOT EXISTS (SELECT 1 FROM crossword_puzzles p WHERE p.day = d.value)
		ORDER BY d.key`, string(encoded))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var missing []string
	for rows.Next() {
		var date string
		if err := rows.Scan(&date); err != nil {
			return nil, err
		}
		missing = append(missing, date)
	}
	return missing, rows.Err()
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
