package queries

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

// ErrPledgeAfterDrawing is returned when a player tries to pick a side after drawing the day's
// doodle: the judge has already seen which side they drew for.
var ErrPledgeAfterDrawing = errors.New("already drew today's doodle")

// ErrAlreadyPledged is returned when a player tries to pick a side again: once picked, it's final.
var ErrAlreadyPledged = errors.New("already picked a side today")

// SaveJudgePledge records whose side the player took on day, when the judge had them pick one.
// eventID is "" outside an event. A pick is final (ErrAlreadyPledged), and can't be made once
// they've drawn the day's doodle (ErrPledgeAfterDrawing).
func SaveJudgePledge(repo *sql.DB, ctx context.Context, userID, day, personalityID, eventID string, joined bool) error {
	drawn, err := HasDrawnDay(repo, ctx, userID, day)
	if err != nil {
		return err
	}
	if drawn {
		return ErrPledgeAfterDrawing
	}
	res, err := repo.ExecContext(ctx, `
		INSERT INTO judge_pledges (user_id, day, personality_id, event_id, joined)
		VALUES (?, ?, ?, NULLIF(?, ''), ?)
		ON CONFLICT (user_id, day) DO NOTHING`,
		userID, day, personalityID, eventID, joined)
	if err != nil {
		return fmt.Errorf("error saving judge pledge: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrAlreadyPledged
	}
	return nil
}

// HasDrawnDay reports whether the player has drawn day's doodle.
func HasDrawnDay(repo *sql.DB, ctx context.Context, userID, day string) (bool, error) {
	var drawn bool
	err := repo.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM user_submissions WHERE user_id = ? AND day = ?)`, userID, day).Scan(&drawn)
	if err != nil {
		return false, fmt.Errorf("error checking for the day's doodle: %w", err)
	}
	return drawn, nil
}

// GetJudgePledge returns whose side the player took on day: joined (true), refused (false), or
// nil when they never answered.
func GetJudgePledge(repo *sql.DB, ctx context.Context, userID, day string) (*bool, error) {
	var joined bool
	err := repo.QueryRowContext(ctx, `SELECT joined FROM judge_pledges WHERE user_id = ? AND day = ?`, userID, day).Scan(&joined)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("error loading judge pledge: %w", err)
	}
	return &joined, nil
}

// GetLastJudgePledge is whose side the player took on the last day before day they picked one
// (joined true or false), or nil if they never have.
func GetLastJudgePledge(repo *sql.DB, ctx context.Context, userID, day string) (*bool, error) {
	var joined bool
	err := repo.QueryRowContext(ctx, `
		SELECT joined FROM judge_pledges
		WHERE user_id = ? AND day < ?
		ORDER BY day DESC LIMIT 1`, userID, day).Scan(&joined)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("error loading last judge pledge: %w", err)
	}
	return &joined, nil
}
