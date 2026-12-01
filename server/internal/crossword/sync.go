package crossword

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"time"
)

const (
	syncEvery = 7 * 24 * time.Hour
	// The sync keeps puzzles in hand for play days from a week back to two weeks ahead, so
	// a day that fails has another week's sync to come right before it's played.
	syncDaysBack, syncDaysAhead = 7, 14
	// How often the server asks whether the weekly sync is due
	syncCheckEvery = 6 * time.Hour
)

// StartWeeklySync checks whether the sync is due now and every few hours after, in the
// background. The claim in RunWeekly keeps it to once a week across every server.
func StartWeeklySync(db *sql.DB) {
	go func() {
		ticker := time.NewTicker(syncCheckEvery)
		defer ticker.Stop()
		for {
			if err := RunWeekly(context.Background(), db, time.Now()); err != nil {
				log.Printf("crossword sync: %v", err)
			}
			<-ticker.C
		}
	}()
}

// RunWeekly syncs from nytminicrossword.com unless a sync already ran this week. Days that
// fail are logged and recorded with the sync rather than returned.
func RunWeekly(ctx context.Context, db *sql.DB, now time.Time) error {
	id, err := claimSync(ctx, db, syncEvery)
	if err != nil || id == 0 {
		return err
	}
	fetched, failed, err := Sync(ctx, db, NewNYTMiniCrossword(), now)
	if failed != nil {
		log.Printf("crossword sync: fetched %d, failed: %v", fetched, failed)
	}
	return errors.Join(err, finishSync(ctx, db, id, fetched, errorText(errors.Join(failed, err))))
}

// Sync fetches and saves any missing puzzles for play days around now. It returns how many
// it saved and why the others failed; err is only for the database letting it down.
func Sync(ctx context.Context, db *sql.DB, src Source, now time.Time) (fetched int, failed, err error) {
	var dates []string
	for d := -syncDaysBack; d <= syncDaysAhead; d++ {
		dates = append(dates, NYTDateFor(now.AddDate(0, 0, d)))
	}
	missing, err := Missing(ctx, db, dates)
	if err != nil {
		return 0, nil, err
	}

	var failures []error
	for _, date := range missing {
		p, err := src.Fetch(ctx, date)
		if err == nil {
			err = p.Validate()
		}
		if err != nil {
			failures = append(failures, fmt.Errorf("%s: %w", date, err))
			continue
		}
		if err := Save(ctx, db, p); err != nil {
			return fetched, errors.Join(failures...), err
		}
		fetched++
	}
	return fetched, errors.Join(failures...), nil
}

func errorText(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}
