package crossword

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/db/models"
	"slices"
	"strings"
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
//
// Until the player has finished the puzzle themselves it's Locked: no times and no order,
// just who has finished (Finished, by username) and who hasn't (Waiting).
type Times struct {
	Day      string        `json:"day"`
	Locked   bool          `json:"locked"`
	Times    []PlayerTime  `json:"times"`
	Finished []models.User `json:"finished"`
	Waiting  []models.User `json:"waiting"`
}

// finishedByName is who finished, by username: all a player may see before they finish.
func finishedByName(times []PlayerTime) []models.User {
	users := make([]models.User, 0, len(times))
	for _, t := range times {
		users = append(users, t.User)
	}
	slices.SortFunc(users, func(a, b models.User) int { return strings.Compare(a.Username, b.Username) })
	return users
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

// bestFirst orders solves s: fastest first; on the same time, fewer checks (an old
// unlimited-help solve after that); then whoever finished earliest.
const bestFirst = `s.seconds, json_array_length(s.checks), s.assisted, s.solved_at`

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
//
// Its times stay locked from a player who hasn't finished it while it's still playable;
// once it's over (see Playable, against today), everyone can see how it went.
func GetTimes(ctx context.Context, db *sql.DB, userID, day, today string) (Times, error) {
	rows, err := db.QueryContext(ctx, joinedCircle+`
		SELECT `+userColumns+`, s.seconds, s.checks, s.assisted, s.solved_at
		FROM circle JOIN users u ON u.id = circle.id
		LEFT JOIN crossword_solves s ON s.user_id = u.id AND s.day = ?
		ORDER BY s.seconds IS NULL, `+bestFirst+`, u.username`,
		userID, userID, userID, day)
	if err != nil {
		return Times{}, err
	}
	defer rows.Close()
	times := Times{Day: day, Times: []PlayerTime{}, Finished: []models.User{}, Waiting: []models.User{}}
	playerFinished := false
	for rows.Next() {
		var u models.User
		var seconds sql.NullInt64
		var checks sql.NullString
		var assisted sql.NullBool
		var solvedAt sql.NullTime
		if err := rows.Scan(append(userFields(&u), &seconds, &checks, &assisted, &solvedAt)...); err != nil {
			return Times{}, err
		}
		if seconds.Valid {
			playerFinished = playerFinished || u.ID == userID
			times.Times = append(times.Times, PlayerTime{u, Solve{int(seconds.Int64), parseChecks(checks), assisted.Bool, solvedAt.Time}})
		} else {
			times.Waiting = append(times.Waiting, u)
		}
	}
	if err := rows.Err(); err != nil {
		return Times{}, err
	}
	if !playerFinished && Playable(day, today) {
		times.Locked = true
		times.Finished = finishedByName(times.Times)
		times.Times = []PlayerTime{}
	}
	return times, nil
}

// playersByDay is every finish by the player and their joined friends on puzzles up to
// the given day, best first within each day.
func playersByDay(ctx context.Context, db *sql.DB, userID, upTo string) (map[string][]PlayerTime, error) {
	rows, err := db.QueryContext(ctx, joinedCircle+`
		SELECT s.day, `+userColumns+`, s.seconds, s.checks, s.assisted, s.solved_at
		FROM circle JOIN users u ON u.id = circle.id
		JOIN crossword_solves s ON s.user_id = u.id
		WHERE s.day <= ?
		ORDER BY s.day, `+bestFirst+`, u.username`,
		userID, userID, userID, upTo)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byDay := map[string][]PlayerTime{}
	for rows.Next() {
		var day string
		var t PlayerTime
		var checks sql.NullString
		fields := append([]any{&day}, userFields(&t.User)...)
		if err := rows.Scan(append(fields, &t.Seconds, &checks, &t.Assisted, &t.SolvedAt)...); err != nil {
			return nil, err
		}
		t.Checks = parseChecks(checks)
		byDay[day] = append(byDay[day], t)
	}
	return byDay, rows.Err()
}
