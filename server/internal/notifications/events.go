package notifications

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/config"
	"drawer-service-backend/internal/db/models"
	"drawer-service-backend/internal/db/queries"
	"drawer-service-backend/internal/events"
	"log"
	"time"
)

const eventNotifierInterval = time.Hour

// eventsEnabled is false outside production unless EVENT_NOTIFICATIONS_ENABLED is set, so
// dev and staging servers don't push to real subscribers. It gates every broadcast: event
// ones and the daily prompt.
func eventsEnabled(cfg *config.Config) bool {
	return cfg.Env == "production" || cfg.EventsNotify
}

// StartEventNotifier checks hourly (and once at startup) for broadcasts that are due (event ones
// and today's prompt) and sends each one at most once. Cloud Run starves this loop between
// requests, so the cron tick endpoint also runs both; claims keep the two from sending twice.
func StartEventNotifier(cfg *config.Config, repo *sql.DB) {
	if !eventsEnabled(cfg) {
		log.Println("Event notifications disabled outside production (set EVENT_NOTIFICATIONS_ENABLED=true to enable)")
		return
	}
	go func() {
		ticker := time.NewTicker(eventNotifierInterval)
		defer ticker.Stop()
		for {
			ctx := context.Background()
			if err := RunEventNotifier(ctx, cfg, repo); err != nil {
				log.Printf("Error sending event notifications: %v", err)
			}
			if err := RunDailyPromptNotifier(ctx, cfg, repo); err != nil {
				log.Printf("Error sending the daily prompt notification: %v", err)
			}
			<-ticker.C
		}
	}()
}

// RunEventNotifier does one pass: it sends every event broadcast that's due and not yet sent.
func RunEventNotifier(ctx context.Context, cfg *config.Config, repo *sql.DB) error {
	if !eventsEnabled(cfg) {
		return nil
	}
	return SendDueEventNotifications(ctx, repo, events.Now(cfg), broadcaster(repo, cfg))
}

// broadcaster sends a notification to every user with a push subscription.
func broadcaster(repo *sql.DB, cfg *config.Config) func(context.Context, models.NotificationData) error {
	return func(ctx context.Context, data models.NotificationData) error {
		userIDs, err := queries.GetPushSubscribedUserIDs(repo, ctx)
		if err != nil {
			return err
		}
		for _, userID := range userIDs {
			if err := SendNotificationToUser(repo, userID, data, cfg); err != nil {
				log.Printf("Failed to send %s notification to user %s: %v", data.Type, userID, err)
			}
		}
		return nil
	}
}

// SendDueEventNotifications broadcasts every event notification due at `now` that hasn't been
// sent yet. The "sent" marker is claimed before sending, so a crash mid-send never resends.
func SendDueEventNotifications(ctx context.Context, repo *sql.DB, now time.Time,
	broadcast func(context.Context, models.NotificationData) error) error {
	allEvents, err := queries.ListEvents(repo, ctx)
	if err != nil {
		return err
	}

	for _, event := range allEvents {
		for _, kind := range events.DueNotifications(event, now) {
			claimed, err := queries.ClaimEventNotification(repo, ctx, event.ID, string(kind))
			if err != nil {
				return err
			}
			if !claimed {
				continue
			}

			title, body := events.NotificationMessage(event, kind)
			log.Printf("Sending event notification %s/%s: %s", event.Slug, kind, body)
			url := "/draw"
			if kind == events.NotificationEnd || kind == events.NotificationLastChance {
				url = "/draw/event/" + event.Slug
			}
			err = broadcast(ctx, models.NotificationData{
				Type:   models.NotificationTypeEvent,
				Title:  title,
				Body:   body,
				URL:    url,
				Action: string(kind),
				Icon:   eventIcons[event.Theme],
			})
			if err != nil {
				log.Printf("Failed to broadcast event notification %s/%s: %v", event.Slug, kind, err)
			}
		}
	}
	return nil
}

// eventIcons are themed versions of the app logo in frontend/public, rendered
// from the same LogoIcon component the app uses; other themes keep the default
var eventIcons = map[string]string{
	"christmas": "/icons/logo-christmas.png",
}
