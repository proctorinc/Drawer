package crossword

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/db/models"
	"time"
)

// Membership is whether a player has joined Late Edition (src/mini/types.ts MiniMembership).
type Membership struct {
	Joined   bool       `json:"joined"`
	JoinedAt *time.Time `json:"joinedAt"`
}

// Join signs a player up for Late Edition. Joining again changes nothing.
func Join(ctx context.Context, db *sql.DB, userID string) error {
	_, err := db.ExecContext(ctx,
		`INSERT INTO crossword_players (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING`, userID)
	return err
}

// GetMembership is whether the player has joined, and when.
func GetMembership(ctx context.Context, db *sql.DB, userID string) (Membership, error) {
	var joinedAt time.Time
	err := db.QueryRowContext(ctx,
		`SELECT joined_at FROM crossword_players WHERE user_id = ?`, userID).Scan(&joinedAt)
	if err == sql.ErrNoRows {
		return Membership{}, nil
	}
	if err != nil {
		return Membership{}, err
	}
	return Membership{Joined: true, JoinedAt: &joinedAt}, nil
}

// PlayerTime is someone's finish on a puzzle (src/mini/types.ts MiniTime).
type PlayerTime struct {
	User models.User `json:"user"`
	Solve
}

// Times is who has finished a puzzle and who hasn't yet (src/mini/types.ts MiniTimes).
type Times struct {
	NYTDate string        `json:"nytDate"`
	Times   []PlayerTime  `json:"times"`
	Waiting []models.User `json:"waiting"`
}

// joinedCircle selects, as circle(id), the player and their accepted friends who have
// joined Late Edition. It takes the player's id three times.
const joinedCircle = `
	WITH circle (id) AS (
		SELECT user_id FROM crossword_players
		WHERE user_id IN (
			SELECT ?
			UNION SELECT user2 FROM friendships WHERE user1 = ? AND state = 'accepted'
			UNION SELECT user1 FROM friendships WHERE user2 = ? AND state = 'accepted'
		)
	)`

// userColumns are the Doodle profile fields of users u, in userFields' order.
const userColumns = `u.id, u.username, u.created_at, u.avatar_type, u.avatar_url, u.decoration, u.color_hue`

// bestFirst orders solves s: no-help before assisted, then fastest, then earliest.
const bestFirst = `s.assisted, s.seconds, s.solved_at`

func userFields(u *models.User) []any {
	return []any{&u.ID, &u.Username, &u.CreatedAt, &u.AvatarType, &u.AvatarURL, &u.Decoration, &u.ColorHue}
}

// JoinedFriends is the player's friends who have joined, by username.
func JoinedFriends(ctx context.Context, db *sql.DB, userID string) ([]models.User, error) {
	rows, err := db.QueryContext(ctx, joinedCircle+`
		SELECT `+userColumns+` FROM circle JOIN users u ON u.id = circle.id
		WHERE u.id != ?
		ORDER BY u.username`, userID, userID, userID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	friends := []models.User{}
	for rows.Next() {
		var u models.User
		if err := rows.Scan(userFields(&u)...); err != nil {
			return nil, err
		}
		friends = append(friends, u)
	}
	return friends, rows.Err()
}

// GetTimes is the finishes on a puzzle by the player and their joined friends, best
// first, and who among them hasn't finished it, by username.
func GetTimes(ctx context.Context, db *sql.DB, userID, nytDate string) (Times, error) {
	rows, err := db.QueryContext(ctx, joinedCircle+`
		SELECT `+userColumns+`, s.seconds, s.assisted, s.solved_at
		FROM circle JOIN users u ON u.id = circle.id
		LEFT JOIN crossword_solves s ON s.user_id = u.id AND s.nyt_date = ?
		ORDER BY s.seconds IS NULL, `+bestFirst+`, u.username`,
		userID, userID, userID, nytDate)
	if err != nil {
		return Times{}, err
	}
	defer rows.Close()
	times := Times{NYTDate: nytDate, Times: []PlayerTime{}, Waiting: []models.User{}}
	for rows.Next() {
		var u models.User
		var seconds sql.NullInt64
		var assisted sql.NullBool
		var solvedAt sql.NullTime
		if err := rows.Scan(append(userFields(&u), &seconds, &assisted, &solvedAt)...); err != nil {
			return Times{}, err
		}
		if seconds.Valid {
			times.Times = append(times.Times, PlayerTime{u, Solve{int(seconds.Int64), assisted.Bool, solvedAt.Time}})
		} else {
			times.Waiting = append(times.Waiting, u)
		}
	}
	return times, rows.Err()
}

// playersByDay is every finish by the player and their joined friends on puzzles up to
// the given NYT date, best first within each day.
func playersByDay(ctx context.Context, db *sql.DB, userID, upTo string) (map[string][]PlayerTime, error) {
	rows, err := db.QueryContext(ctx, joinedCircle+`
		SELECT s.nyt_date, `+userColumns+`, s.seconds, s.assisted, s.solved_at
		FROM circle JOIN users u ON u.id = circle.id
		JOIN crossword_solves s ON s.user_id = u.id
		WHERE s.nyt_date <= ?
		ORDER BY s.nyt_date, `+bestFirst+`, u.username`,
		userID, userID, userID, upTo)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byDay := map[string][]PlayerTime{}
	for rows.Next() {
		var nytDate string
		var t PlayerTime
		fields := append([]any{&nytDate}, userFields(&t.User)...)
		if err := rows.Scan(append(fields, &t.Seconds, &t.Assisted, &t.SolvedAt)...); err != nil {
			return nil, err
		}
		byDay[nytDate] = append(byDay[nytDate], t)
	}
	return byDay, rows.Err()
}
