package notifications

import (
	"context"
	"drawer-service-backend/internal/db/dbtest"
	"drawer-service-backend/internal/db/models"
	"testing"
	"time"
)

func TestSendDailyPromptNotificationOncePerDay(t *testing.T) {
	repo := dbtest.NewEventsDB(t)
	ctx := context.Background()
	dbtest.Exec(t, repo, `INSERT INTO daily_prompts (day, colors, prompt) VALUES
		('2026-10-01', '[]', 'a cat on a bike'), ('2026-10-02', '[]', 'a goose in a hat')`)

	var sent []models.NotificationData
	broadcast := func(_ context.Context, data models.NotificationData) error {
		sent = append(sent, data)
		return nil
	}
	run := func(now string) {
		t.Helper()
		at, _ := time.Parse(time.RFC3339, now)
		if err := SendDailyPromptNotification(ctx, repo, at, broadcast); err != nil {
			t.Fatal(err)
		}
	}

	run("2026-09-30T12:00:00Z") // no prompt that day
	if len(sent) != 0 {
		t.Fatalf("sent %d with no prompt", len(sent))
	}

	// Every tick (and restart) of a day sends that day's prompt once
	run("2026-10-01T00:05:00Z")
	run("2026-10-01T00:20:00Z")
	run("2026-10-01T23:50:00Z")
	run("2026-10-02T00:05:00Z")
	run("2026-10-02T09:00:00Z")
	if len(sent) != 2 || sent[0].Body != "a cat on a bike" || sent[1].Body != "a goose in a hat" ||
		sent[0].Type != models.NotificationTypeDailyPrompt || sent[0].URL != "/draw" {
		t.Fatalf("got %+v", sent)
	}
}
