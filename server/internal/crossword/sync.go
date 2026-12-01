package crossword

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"time"

	"drawer-service-backend/internal/ai"
)

const (
	syncEvery = 7 * 24 * time.Hour
	// The sync keeps puzzles in hand for play days from a week back to two weeks ahead, so
	// a day that fails has another week's sync to come right before it's played.
	syncDaysBack, syncDaysAhead = 7, 14
	// How often the server asks whether the weekly sync is due, and fills gaps (FillSoon)
	syncCheckEvery = 6 * time.Hour
	// Days from today that FillSoon keeps filled, with a stand-in if need be
	fillDaysAhead = 2
	// How many years back a stand-in may come from (see Fallback)
	fallbackYears = 3
)

// StartWeeklySync checks whether the sync is due now and every few hours after, in the
// background, and writes details for any puzzles without them. The claim in RunWeekly keeps
// the scrape to once a week across every server. talker is the AI to write details with,
// asked each time since the AI can be turned on and off; it may return nil.
//
// Each check also runs the health check (RunHealth), with alert to tell the admins.
func StartWeeklySync(db *sql.DB, src Source, talker func(context.Context) ai.Talker, alert func(context.Context, []string) error) {
	go func() {
		ticker := time.NewTicker(syncCheckEvery)
		defer ticker.Stop()
		for {
			ctx := context.Background()
			if err := RunWeekly(ctx, db, src, time.Now()); err != nil {
				log.Printf("crossword sync: %v", err)
			}
			if err := RunFillSoon(ctx, db, src, time.Now()); err != nil {
				log.Printf("crossword fill: %v", err)
			}
			if err := RunDescribe(ctx, db, talker(ctx)); err != nil {
				log.Printf("crossword details: %v", err)
			}
			notify := func(problems []string) error { return alert(ctx, problems) }
			if err := RunHealth(ctx, db, time.Now(), true, notify); err != nil {
				log.Printf("crossword health: %v", err)
			}
			<-ticker.C
		}
	}()
}

// RunDescribe writes details for a batch of puzzles that have none. Puzzles the AI fails on
// are logged and left for next time rather than returned.
func RunDescribe(ctx context.Context, db *sql.DB, talker ai.Talker) error {
	described, failed, err := DescribeMissing(ctx, db, talker)
	if failed != nil {
		log.Printf("crossword details: described %d, failed: %v", described, failed)
	}
	return err
}

// RunWeekly syncs from src unless a sync already ran this week. Days that
// fail are logged and recorded with the sync rather than returned.
func RunWeekly(ctx context.Context, db *sql.DB, src Source, now time.Time) error {
	id, err := claimSync(ctx, db, syncEvery)
	if err != nil || id == 0 {
		return err
	}
	fetched, failed, err := Sync(ctx, db, src, now)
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
		dates = append(dates, DayFor(now.AddDate(0, 0, d)))
	}
	missing, err := Missing(ctx, db, dates)
	if err != nil {
		return 0, nil, err
	}

	today := DayFor(now)
	var failures []error
	for _, date := range missing {
		// A stand-in only for a day about to be played: further out, the source may yet
		// post it before the next sync
		soon := date <= DayFor(now.AddDate(0, 0, fillDaysAhead))
		saved, err := fetchDay(ctx, db, src, date, soon && date >= today)
		if errors.Is(err, errDatabase) {
			return fetched, errors.Join(failures...), err
		}
		if err != nil {
			failures = append(failures, fmt.Errorf("%s: %w", date, err))
		}
		if saved {
			fetched++
		}
	}
	return fetched, errors.Join(failures...), nil
}

// RunFillSoon fills today's and the next couple of days' minis if any are missing, with a
// stand-in if the source has none. Unlike the weekly sync it runs every check, so a gap
// right before a day is played gets filled in time. Failures are logged, not returned;
// the health check tells the admins about days still missing (see CheckHealth).
func RunFillSoon(ctx context.Context, db *sql.DB, src Source, now time.Time) error {
	var dates []string
	for d := 0; d <= fillDaysAhead; d++ {
		dates = append(dates, DayFor(now.AddDate(0, 0, d)))
	}
	missing, err := Missing(ctx, db, dates)
	if err != nil {
		return err
	}
	for _, date := range missing {
		saved, err := fetchDay(ctx, db, src, date, true)
		if errors.Is(err, errDatabase) {
			return err
		}
		if err != nil {
			log.Printf("crossword fill %s: %v", date, err)
		} else if saved {
			log.Printf("crossword fill %s: saved", date)
		}
	}
	return nil
}

// errDatabase marks a failure saving rather than fetching: the caller should stop.
var errDatabase = errors.New("database")

// fetchDay fetches and saves a day's mini. If the source has none and standIn is set, it
// tries the same weekday a year back, then two and three, skipping any puzzle already used
// for another day. It reports whether it saved one; the error says why not.
func fetchDay(ctx context.Context, db *sql.DB, src Source, day string, standIn bool) (bool, error) {
	p, err := src.Fetch(ctx, day)
	if err == nil {
		err = p.Validate()
	}
	if err == nil {
		if saveErr := Save(ctx, db, p); saveErr != nil {
			return false, fmt.Errorf("%w: %v", errDatabase, saveErr)
		}
		return true, nil
	}
	fallback, ok := src.(Fallback)
	if !standIn || !ok {
		return false, err
	}
	failures := []error{err}
	for years := 1; years <= fallbackYears; years++ {
		p, fbErr := fallback.FetchYearsBack(ctx, day, years)
		if fbErr == nil {
			fbErr = p.Validate()
		}
		if fbErr == nil {
			used, usedErr := SourceUsed(ctx, db, p.SourceURL)
			if usedErr != nil {
				return false, fmt.Errorf("%w: %v", errDatabase, usedErr)
			}
			if used {
				fbErr = fmt.Errorf("%s was already played", p.SourceURL)
			}
		}
		if fbErr != nil {
			failures = append(failures, fmt.Errorf("%d years back: %w", years, fbErr))
			continue
		}
		if saveErr := Save(ctx, db, p); saveErr != nil {
			return false, fmt.Errorf("%w: %v", errDatabase, saveErr)
		}
		log.Printf("crossword: %s filled with a stand-in, %s", day, p.SourceURL)
		return true, nil
	}
	return false, errors.Join(failures...)
}

func errorText(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}
