package queries

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/db/models"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
)

// SettingRedosCountForStreaks is the app setting ("true" or anything else) that lets drawings
// made with a redo count toward streaks. Off unless an admin turns it on.
const SettingRedosCountForStreaks = "redos_count_for_streaks"

// streakDay is a SQL condition on a user_submissions row: whether it counts toward streaks.
// Redone days only do when admins have said so.
func streakDay() string {
	return `(redo = 0 OR EXISTS (SELECT 1 FROM app_settings WHERE key = '` +
		SettingRedosCountForStreaks + `' AND value = 'true'))`
}

// MaxRedoDays caps how many missed prompts a player is offered at once.
const MaxRedoDays = 60

// RedoGrant lets a player draw one prompt they missed: Day's, or any day since they joined
// when Day is nil. A grant for a day they already drew first offers to wipe that drawing (see
// ResetDay), which leaves the day missed for the grant to cover.
type RedoGrant struct {
	ID        string    `json:"id"`
	UserID    string    `json:"userId"`
	Day       *string   `json:"day"`
	Note      string    `json:"note"`
	CreatedAt time.Time `json:"createdAt"`
	// Set once a drawing has used it
	UsedAt  *time.Time `json:"usedAt"`
	UsedDay *string    `json:"usedDay"`
	// Set once the player has wiped their drawing of Day to draw it again
	ResetAt *time.Time `json:"resetAt"`
}

// AdminRedoGrant is a grant with who it's for and who gave it.
type AdminRedoGrant struct {
	RedoGrant
	Username  string  `json:"username"`
	GrantedBy *string `json:"grantedBy"`
}

// CreateRedoGrant gives userID a redo: for day, or for any missed day when day is nil.
func CreateRedoGrant(repo *sql.DB, ctx context.Context, userID string, day *string, note, grantedBy string) (string, error) {
	id := uuid.New().String()
	_, err := repo.ExecContext(ctx,
		`INSERT INTO redo_grants (id, user_id, day, note, granted_by) VALUES (?, ?, ?, ?, ?)`,
		id, userID, day, note, grantedBy)
	if err != nil {
		return "", fmt.Errorf("error granting %s a redo: %w", userID, err)
	}
	return id, nil
}

// RevokeRedoGrant takes back an unused grant. False if there was no such unused grant, or the
// player already wiped a drawing with it: taking it back then would leave them unable to redraw.
func RevokeRedoGrant(repo *sql.DB, ctx context.Context, id string) (bool, error) {
	res, err := repo.ExecContext(ctx,
		`DELETE FROM redo_grants WHERE id = ? AND used_at IS NULL AND reset_at IS NULL`, id)
	if err != nil {
		return false, fmt.Errorf("error revoking redo %s: %w", id, err)
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

const redoGrantColumns = `g.id, g.user_id, g.day, g.note, g.created_at, g.used_at, g.used_day, g.reset_at`

func scanRedoGrant(scan func(...any) error, extra ...any) (RedoGrant, error) {
	var (
		g       RedoGrant
		day     sql.NullString
		usedAt  sql.NullTime
		usedDay sql.NullString
		resetAt sql.NullTime
	)
	err := scan(append([]any{&g.ID, &g.UserID, &day, &g.Note, &g.CreatedAt, &usedAt, &usedDay, &resetAt}, extra...)...)
	if day.Valid {
		g.Day = &day.String
	}
	if usedAt.Valid {
		g.UsedAt = &usedAt.Time
	}
	if usedDay.Valid {
		g.UsedDay = &usedDay.String
	}
	if resetAt.Valid {
		g.ResetAt = &resetAt.Time
	}
	return g, err
}

// ListRedoGrants returns the newest grants, for admins.
func ListRedoGrants(repo *sql.DB, ctx context.Context, limit int) ([]AdminRedoGrant, error) {
	rows, err := repo.QueryContext(ctx, `
		SELECT `+redoGrantColumns+`, u.username, gb.username
		FROM redo_grants g
		JOIN users u ON u.id = g.user_id
		LEFT JOIN users gb ON gb.id = g.granted_by
		ORDER BY g.used_at IS NOT NULL, datetime(g.created_at) DESC
		LIMIT ?`, limit)
	if err != nil {
		return nil, fmt.Errorf("error listing redos: %w", err)
	}
	defer rows.Close()

	list := []AdminRedoGrant{}
	for rows.Next() {
		var (
			a         AdminRedoGrant
			grantedBy sql.NullString
		)
		a.RedoGrant, err = scanRedoGrant(rows.Scan, &a.Username, &grantedBy)
		if err != nil {
			return nil, fmt.Errorf("error scanning redo: %w", err)
		}
		if grantedBy.Valid {
			a.GrantedBy = &grantedBy.String
		}
		list = append(list, a)
	}
	return list, rows.Err()
}

// UnusedRedoGrants returns userID's grants that are still to be used, oldest first.
func UnusedRedoGrants(repo *sql.DB, ctx context.Context, userID string) ([]RedoGrant, error) {
	rows, err := repo.QueryContext(ctx, `
		SELECT `+redoGrantColumns+` FROM redo_grants g
		WHERE g.user_id = ? AND g.used_at IS NULL
		ORDER BY datetime(g.created_at)`, userID)
	if err != nil {
		return nil, fmt.Errorf("error fetching %s's redos: %w", userID, err)
	}
	defer rows.Close()

	grants := []RedoGrant{}
	for rows.Next() {
		g, err := scanRedoGrant(rows.Scan)
		if err != nil {
			return nil, fmt.Errorf("error scanning redo: %w", err)
		}
		grants = append(grants, g)
	}
	return grants, rows.Err()
}

// FreeRedoDays are the days, First to Last inclusive, anyone can redo without spending a
// grant: a live event's countdown days. The zero value covers none.
type FreeRedoDays struct {
	First, Last string
}

// Covers reports whether day is one of them.
func (f FreeRedoDays) Covers(day string) bool {
	return f.First != "" && f.First <= day && day <= f.Last
}

// RedoableDays returns the days userID can redo right now, newest first, leaving out except
// (yesterday's prompt while it can still be finished late, which needs no redo).
func RedoableDays(repo *sql.DB, ctx context.Context, userID, today, except string, free FreeRedoDays) ([]string, error) {
	rows, err := repo.QueryContext(ctx, `
		SELECT dp.day FROM daily_prompts dp
		WHERE dp.day != ? AND `+redoableDay+`
		ORDER BY dp.day DESC
		LIMIT ?`, append(append([]any{except}, redoableDayArgs(userID, today, free)...), MaxRedoDays)...)
	if err != nil {
		return nil, fmt.Errorf("error finding %s's redoable days: %w", userID, err)
	}
	defer rows.Close()

	days := []string{}
	for rows.Next() {
		var day string
		if err := rows.Scan(&day); err != nil {
			return nil, err
		}
		days = append(days, day)
	}
	return days, rows.Err()
}

// redoableDay is a SQL condition on daily_prompts dp: a prompt before today that the user never
// drew, which is a free day or one of their unused grants covers (its own day, or any day since
// they joined). Its arguments are redoableDayArgs.
const redoableDay = `dp.day < ?
	AND NOT EXISTS (SELECT 1 FROM user_submissions s WHERE s.user_id = ? AND s.day = dp.day)
	AND (dp.day BETWEEN ? AND ? OR EXISTS (
		SELECT 1 FROM redo_grants g
		WHERE g.user_id = ? AND g.used_at IS NULL
			AND (g.day = dp.day OR (g.day IS NULL
				AND dp.day >= (SELECT date(created_at) FROM users WHERE id = ?)))
	))`

func redoableDayArgs(userID, today string, free FreeRedoDays) []any {
	return []any{today, userID, free.First, free.Last, userID, userID}
}

// ErrNoRedo means the player has no unused grant that covers the day, or the day can't be
// redone (it isn't past, has no prompt, or they already drew it).
var ErrNoRedo = errors.New("no redo for that day")

// InsertRedoSubmission records a drawing of a missed day. A day the player wiped to draw again
// uses up the grant they wiped it with; else a free day costs nothing, and any other uses up one
// of userID's grants, together with the drawing: a grant for that very day if they have one,
// else an any-day one. ErrNoRedo if none applies.
func InsertRedoSubmission(repo *sql.DB, ctx context.Context, userID, day, today string, free FreeRedoDays) (string, error) {
	tx, err := repo.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()

	var redoable bool
	err = tx.QueryRowContext(ctx, `
		SELECT EXISTS (SELECT 1 FROM daily_prompts dp WHERE dp.day = ? AND `+redoableDay+`)`,
		append([]any{day}, redoableDayArgs(userID, today, free)...)...).Scan(&redoable)
	if err != nil {
		return "", fmt.Errorf("error checking %s's redo for %s: %w", userID, day, err)
	}
	if !redoable {
		return "", ErrNoRedo
	}

	// A wiped day is drawn again as it was before: a redo only if the wiped drawing was one
	redo, wiped, err := spendResetGrant(tx, ctx, userID, day)
	if err != nil {
		return "", err
	}
	if !wiped {
		redo = true
		if !free.Covers(day) {
			if err := useRedoGrant(tx, ctx, userID, day); err != nil {
				return "", err
			}
		}
	}

	id := uuid.New().String()
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO user_submissions (id, user_id, day, redo) VALUES (?, ?, ?, ?)`, id, userID, day, redo); err != nil {
		return "", fmt.Errorf("error recording %s's redo for %s: %w", userID, day, err)
	}
	return id, tx.Commit()
}

// useRedoGrant spends one of userID's grants on day: the particular day's first, so an any-day
// one stays free for another day. ErrNoRedo if none covers it.
func useRedoGrant(tx *sql.Tx, ctx context.Context, userID, day string) error {
	res, err := tx.ExecContext(ctx, `
		UPDATE redo_grants SET used_at = CURRENT_TIMESTAMP, used_day = ?
		WHERE id = (
			SELECT id FROM redo_grants
			WHERE user_id = ? AND used_at IS NULL AND (day = ? OR day IS NULL)
			ORDER BY day IS NULL, datetime(created_at)
			LIMIT 1
		)`, day, userID, day)
	if err != nil {
		return fmt.Errorf("error using %s's redo: %w", userID, err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNoRedo
	}
	return nil
}

// execer is a *sql.DB or a *sql.Tx
type execer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

// spendResetGrant uses up the grant userID wiped their drawing of day with, now that they've
// drawn it again. wiped is false when there's none; redo is whether the wiped drawing was a redo.
func spendResetGrant(db execer, ctx context.Context, userID, day string) (redo, wiped bool, err error) {
	err = db.QueryRowContext(ctx, `
		UPDATE redo_grants SET used_at = CURRENT_TIMESTAMP, used_day = day
		WHERE id = (
			SELECT id FROM redo_grants
			WHERE user_id = ? AND day = ? AND reset_at IS NOT NULL AND used_at IS NULL
			LIMIT 1
		)
		RETURNING reset_redo`, userID, day).Scan(&redo)
	if errors.Is(err, sql.ErrNoRows) {
		return false, false, nil
	}
	if err != nil {
		return false, false, fmt.Errorf("error using %s's reset of %s: %w", userID, day, err)
	}
	return redo, true, nil
}

// SpendResetGrant uses up the grant userID wiped their drawing of day with, once they've drawn it
// again the usual way (today's prompt, or yesterday's finished late). Nothing if there's none.
func SpendResetGrant(repo *sql.DB, ctx context.Context, userID, day string) error {
	_, _, err := spendResetGrant(repo, ctx, userID, day)
	return err
}

// ResetOffer is a grant for a day the player already drew: they can wipe that drawing and draw
// the day again.
type ResetOffer struct {
	GrantID      string `json:"grantId"`
	Day          string `json:"day"`
	Note         string `json:"note"`
	SubmissionID string `json:"submissionId"`
	// Filled in by the caller, which knows where images live
	ImageURL string   `json:"imageUrl"`
	Prompt   string   `json:"prompt"`
	Colors   []string `json:"colors"`
}

// ResetOffers returns userID's unused grants for days they've drawn, newest day first.
func ResetOffers(repo *sql.DB, ctx context.Context, userID string) ([]ResetOffer, error) {
	rows, err := repo.QueryContext(ctx, `
		SELECT g.id, g.day, g.note, s.id, `+SidePrompt("s", "dp")+`, `+SideColors("s", "dp")+`
		FROM redo_grants g
		JOIN user_submissions s ON s.user_id = g.user_id AND s.day = g.day
		JOIN daily_prompts dp ON dp.day = g.day
		WHERE g.user_id = ? AND g.used_at IS NULL AND g.reset_at IS NULL
		ORDER BY g.day DESC`, userID)
	if err != nil {
		return nil, fmt.Errorf("error fetching %s's resets: %w", userID, err)
	}
	defer rows.Close()

	offers := []ResetOffer{}
	for rows.Next() {
		var (
			o      ResetOffer
			colors string
		)
		if err := rows.Scan(&o.GrantID, &o.Day, &o.Note, &o.SubmissionID, &o.Prompt, &colors); err != nil {
			return nil, fmt.Errorf("error scanning %s's resets: %w", userID, err)
		}
		if err := json.Unmarshal([]byte(colors), &o.Colors); err != nil {
			return nil, fmt.Errorf("error reading %s's colors: %w", o.Day, err)
		}
		offers = append(offers, o)
	}
	return offers, rows.Err()
}

// ErrNoReset means userID holds no unused grant by that id for a day they've drawn.
var ErrNoReset = errors.New("no drawing to wipe with that redo")

// ResetDay wipes userID's drawing of the day grantID is for, for good: the drawing with its
// comments, reactions, pins and AI judging, and their start on it, so the day is as if they
// never drew it. The grant stays unused, to cover drawing the day again. It returns the day and
// the wiped drawing's id, whose image is the caller's to delete. ErrNoReset if there's none.
func ResetDay(repo *sql.DB, ctx context.Context, userID, grantID string) (day, submissionID string, err error) {
	tx, err := repo.BeginTx(ctx, nil)
	if err != nil {
		return "", "", err
	}
	defer tx.Rollback()

	var redo bool
	err = tx.QueryRowContext(ctx, `
		SELECT g.day, s.id, s.redo FROM redo_grants g
		JOIN user_submissions s ON s.user_id = g.user_id AND s.day = g.day
		WHERE g.id = ? AND g.user_id = ? AND g.used_at IS NULL AND g.reset_at IS NULL`,
		grantID, userID).Scan(&day, &submissionID, &redo)
	if errors.Is(err, sql.ErrNoRows) {
		return "", "", ErrNoReset
	}
	if err != nil {
		return "", "", fmt.Errorf("error finding %s's drawing to wipe: %w", userID, err)
	}

	// Children first, so it all goes whether or not foreign keys are enforced
	for _, query := range []string{
		`DELETE FROM reactions WHERE content_type = 'comment' AND content_id IN (SELECT CAST(id AS TEXT) FROM comments WHERE submission_id = ?)`,
		`DELETE FROM ai_mention_checks WHERE comment_id IN (SELECT id FROM comments WHERE submission_id = ?)`,
		`DELETE FROM comments WHERE submission_id = ?`,
		`DELETE FROM reactions WHERE content_type = 'submission' AND content_id = ?`,
		`DELETE FROM user_favorite_submissions WHERE submission_id = ?`,
		`DELETE FROM ai_replies WHERE submission_id = ?`,
		`DELETE FROM ai_auto_replies WHERE submission_id = ?`,
		`DELETE FROM ai_reviews WHERE submission_id = ?`,
		// The judge's log keeps a copy of the image
		`DELETE FROM ai_runs WHERE submission_id = ?`,
		`DELETE FROM user_submissions WHERE id = ?`,
	} {
		if _, err := tx.ExecContext(ctx, query, submissionID); err != nil {
			return "", "", fmt.Errorf("error wiping %s's drawing %s: %w", userID, submissionID, err)
		}
	}
	// Else yesterday's could be "finished late" without the grant
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM drawing_starts WHERE user_id = ? AND day = ?`, userID, day); err != nil {
		return "", "", fmt.Errorf("error clearing %s's start on %s: %w", userID, day, err)
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE redo_grants SET reset_at = CURRENT_TIMESTAMP, reset_redo = ? WHERE id = ?`,
		redo, grantID); err != nil {
		return "", "", fmt.Errorf("error noting %s's reset of %s: %w", userID, day, err)
	}
	return day, submissionID, tx.Commit()
}

// AttachSubmissionFlags marks the submissions that were pinned late or drawn with a redo.
func AttachSubmissionFlags(repo *sql.DB, ctx context.Context, submissions []*models.UserPromptSubmission) error {
	if len(submissions) == 0 {
		return nil
	}
	ids := make([]any, 0, len(submissions))
	for _, s := range submissions {
		ids = append(ids, s.ID)
	}
	rows, err := repo.QueryContext(ctx,
		`SELECT id, late, redo FROM user_submissions WHERE (late = 1 OR redo = 1) AND id IN (`+placeholders(len(ids))+`)`,
		ids...)
	if err != nil {
		return fmt.Errorf("error fetching submission flags: %w", err)
	}
	defer rows.Close()

	type flags struct{ late, redo bool }
	found := map[string]flags{}
	for rows.Next() {
		var (
			id string
			f  flags
		)
		if err := rows.Scan(&id, &f.late, &f.redo); err != nil {
			return fmt.Errorf("error scanning submission flags: %w", err)
		}
		found[id] = f
	}
	for _, s := range submissions {
		s.Late, s.Redo = found[s.ID].late, found[s.ID].redo
	}
	return rows.Err()
}

// PlayerDay is one past prompt and what a player did with it, for admins deciding on redos.
type PlayerDay struct {
	Day    string   `json:"day"`
	Prompt string   `json:"prompt"`
	Colors []string `json:"colors"`
	// "drawn", "late" (finished after rollover), "redo" (drawn with a redo) or "missed"
	Status string `json:"status"`
}

// PlayerDays returns the prompts since userID joined, newest first, each with whether and how
// they drew it: those before today, and today's once they've drawn it.
func PlayerDays(repo *sql.DB, ctx context.Context, userID, today string, limit int) ([]PlayerDay, error) {
	rows, err := repo.QueryContext(ctx, `
		SELECT dp.day, dp.prompt, dp.colors,
			CASE WHEN s.id IS NULL THEN 'missed'
				WHEN s.redo = 1 THEN 'redo'
				WHEN s.late = 1 THEN 'late'
				ELSE 'drawn' END
		FROM daily_prompts dp
		LEFT JOIN user_submissions s ON s.user_id = ? AND s.day = dp.day
		WHERE (dp.day < ? OR (dp.day = ? AND s.id IS NOT NULL))
			AND dp.day >= (SELECT date(created_at) FROM users WHERE id = ?)
		ORDER BY dp.day DESC
		LIMIT ?`, userID, today, today, userID, limit)
	if err != nil {
		return nil, fmt.Errorf("error listing %s's days: %w", userID, err)
	}
	defer rows.Close()

	days := []PlayerDay{}
	for rows.Next() {
		var (
			d      PlayerDay
			colors string
		)
		if err := rows.Scan(&d.Day, &d.Prompt, &colors, &d.Status); err != nil {
			return nil, fmt.Errorf("error scanning %s's days: %w", userID, err)
		}
		if err := json.Unmarshal([]byte(colors), &d.Colors); err != nil {
			return nil, fmt.Errorf("error reading %s's colors: %w", d.Day, err)
		}
		days = append(days, d)
	}
	return days, rows.Err()
}
