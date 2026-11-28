package notifications

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/config"
	"drawer-service-backend/internal/db/models"
	"drawer-service-backend/internal/db/queries"
	"drawer-service-backend/internal/utils"
	"errors"
	"log"
	"time"
)

// RunDailyPromptNotifier tells every subscriber today's prompt, once, on the first pass after
// it goes live (the server's midnight, as in HandleGetDailyPrompt).
func RunDailyPromptNotifier(ctx context.Context, cfg *config.Config, repo *sql.DB) error {
	if !eventsEnabled(cfg) {
		return nil
	}
	return SendDailyPromptNotification(ctx, repo, time.Now(), broadcaster(repo, cfg))
}

// SendDailyPromptNotification broadcasts the prompt for `now`'s day unless it already went out.
// The claim comes before the send, so a crash mid-send never resends.
func SendDailyPromptNotification(ctx context.Context, repo *sql.DB, now time.Time,
	broadcast func(context.Context, models.NotificationData) error) error {
	day := utils.GetFormattedDate(now)
	prompt, err := queries.GetDailyPrompt(repo, ctx, day)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}

	claimed, err := queries.ClaimDailyPromptNotification(repo, ctx, day)
	if err != nil || !claimed {
		return err
	}

	log.Printf("Sending the daily prompt notification for %s: %s", day, prompt.Prompt)
	return broadcast(ctx, models.NotificationData{
		Type:   models.NotificationTypeDailyPrompt,
		Title:  "Today's prompt is out",
		Body:   prompt.Prompt,
		URL:    "/draw",
		Action: "new_prompt",
	})
}
