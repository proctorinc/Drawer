package queries

import (
	"context"
	"database/sql"
)

// GetUserPushSubscriptions is the user's devices subscribed to app's notifications, or
// to every app's for ""
func GetUserPushSubscriptions(repo *sql.DB, ctx context.Context, userID, app string) ([]struct {
	Endpoint string
	P256dh   string
	Auth     string
}, error) {
	query := `SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ? AND (? = '' OR app = ?)`
	rows, err := repo.QueryContext(ctx, query, userID, app, app)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var subscriptions []struct {
		Endpoint string
		P256dh   string
		Auth     string
	}
	for rows.Next() {
		var sub struct {
			Endpoint string
			P256dh   string
			Auth     string
		}
		if err := rows.Scan(&sub.Endpoint, &sub.P256dh, &sub.Auth); err != nil {
			return nil, err
		}
		subscriptions = append(subscriptions, sub)
	}
	return subscriptions, nil
}

func DeletePushSubscription(repo *sql.DB, ctx context.Context, endpoint string) error {
	_, err := repo.ExecContext(ctx, `DELETE FROM push_subscriptions WHERE endpoint = ?`, endpoint)
	return err
}

// AppNotificationsPaused is whether the user has paused app's notifications everywhere
func AppNotificationsPaused(repo *sql.DB, ctx context.Context, userID, app string) (bool, error) {
	var paused bool
	err := repo.QueryRowContext(ctx, `SELECT paused FROM notification_settings WHERE user_id = ? AND app = ?`, userID, app).Scan(&paused)
	if err == sql.ErrNoRows {
		return false, nil
	}
	return paused, err
}

// SetAppNotificationsPaused pauses app's notifications for the user, or unpauses them
func SetAppNotificationsPaused(repo *sql.DB, ctx context.Context, userID, app string, paused bool) error {
	_, err := repo.ExecContext(ctx, `
		INSERT INTO notification_settings (user_id, app, paused) VALUES (?, ?, ?)
		ON CONFLICT (user_id, app) DO UPDATE SET paused = excluded.paused`, userID, app, paused)
	return err
}
