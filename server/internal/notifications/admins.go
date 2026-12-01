package notifications

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"drawer-service-backend/internal/config"
	"drawer-service-backend/internal/db/models"
)

// AlertAdmins pushes a warning to every admin's devices: the first problem, and how many
// more there are. The admin overview lists them all.
func AlertAdmins(ctx context.Context, repo *sql.DB, cfg *config.Config, title string, problems []string) error {
	if len(problems) == 0 {
		return nil
	}
	rows, err := repo.QueryContext(ctx, `SELECT id FROM users WHERE role = 'admin'`)
	if err != nil {
		return err
	}
	var admins []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		admins = append(admins, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	body := problems[0]
	if len(problems) > 1 {
		body += fmt.Sprintf(" (+%d more)", len(problems)-1)
	}
	data := models.NotificationData{Type: models.NotificationTypeAdminAlert, Title: title, Body: body, URL: "/draw/admin"}
	var failures []error
	for _, id := range admins {
		if err := SendNotificationToUser(repo, id, data, cfg); err != nil {
			failures = append(failures, fmt.Errorf("admin %s: %w", id, err))
		}
	}
	return errors.Join(failures...)
}
