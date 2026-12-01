package crossword

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"path"
	"strings"
	"time"
)

// Late Edition runs itself: the sync fetches puzzles weeks ahead, FillSoon plugs gaps with
// stand-ins, and the AI writes the titles. CheckHealth looks for what that couldn't fix,
// so an admin hears about it (RunHealth) before players do.

const (
	// Days from today that must have a mini (today's and the next three)
	healthDaysAhead = 3
	// How far ahead to look for a small Saturday or a stand-in
	healthLookAhead = 14
	// A sync older than this is too old to still be worth mentioning its failures
	healthSyncWindow = 8 * 24 * time.Hour
)

// CheckHealth lists anything wrong with the minis around now that an admin should fix,
// each a sentence saying what and what to do; nothing when all's well. syncOn is whether
// the sync is set up to run at all.
func CheckHealth(ctx context.Context, db *sql.DB, now time.Time, syncOn bool) ([]string, error) {
	var problems []string
	if !syncOn {
		problems = append(problems, "The puzzle sync is off (CROSSWORD_SOURCE_URL isn't set), so no new minis are coming in.")
	}

	today := DayFor(now)
	var soon []string
	for d := 0; d <= healthDaysAhead; d++ {
		soon = append(soon, DayFor(now.AddDate(0, 0, d)))
	}
	missing, err := Missing(ctx, db, soon)
	if err != nil {
		return nil, err
	}
	for _, day := range missing {
		problems = append(problems, fmt.Sprintf(
			"No mini for %s: the source didn't have it and no stand-in could be found. Backfill it with cmd/crossword.",
			formatHealthDay(day, today)))
	}

	rows, err := db.QueryContext(ctx,
		`SELECT day, width, height, source_url FROM crossword_puzzles WHERE day >= ? AND day <= ? ORDER BY day`,
		Yesterday(today), DayFor(now.AddDate(0, 0, healthLookAhead)))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var day, sourceURL string
		var width, height int
		if err := rows.Scan(&day, &width, &height, &sourceURL); err != nil {
			return nil, err
		}
		if IsSpecial(day) && width*height <= 25 {
			problems = append(problems, fmt.Sprintf(
				"The mini for %s is the weekly special but only %d×%d: the source may have moved its big puzzle off Saturdays.",
				formatHealthDay(day, today), width, height))
		}
		if published, ok := publishedOn(sourceURL); ok && isStandIn(day, published) {
			problems = append(problems, fmt.Sprintf(
				"The mini for %s is a stand-in from %s, as the source had nothing for %s. Nothing to do unless it turns up.",
				formatHealthDay(day, today), published, expectedSource(day)))
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	var ranAt time.Time
	var failed string
	err = db.QueryRowContext(ctx,
		`SELECT ran_at, failed FROM crossword_syncs ORDER BY id DESC LIMIT 1`).Scan(&ranAt, &failed)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if failed != "" && now.Sub(ranAt) < healthSyncWindow {
		if len(failed) > 300 {
			failed = failed[:300] + "…"
		}
		problems = append(problems, "The last puzzle sync had trouble: "+failed)
	}
	return problems, nil
}

// isStandIn says whether a day's puzzle, published on published, is a stand-in: whole
// years of weeks earlier than the day's own (see Fallback). Anything else is the day's own,
// including the puzzles played under the old 30-day lag, which aren't worth a warning.
func isStandIn(day, published string) bool {
	own, err := time.Parse(dateLayout, expectedSource(day))
	if err != nil {
		return false
	}
	from, err := time.Parse(dateLayout, published)
	if err != nil {
		return false
	}
	back := int(own.Sub(from).Hours()/24 + 0.5)
	return back > 0 && back%(weeksInAYear*7) == 0
}

// expectedSource is the date a day's own puzzle was published, YYYY-MM-DD.
func expectedSource(day string) string {
	t, err := time.Parse(dateLayout, day)
	if err != nil {
		return ""
	}
	return t.AddDate(0, 0, -sourceLagDays).Format(dateLayout)
}

// publishedOn reads the publish date off a source page's URL (…/M-D-YY).
func publishedOn(sourceURL string) (string, bool) {
	if sourceURL == "" {
		return "", false
	}
	t, err := time.Parse("1-2-06", path.Base(strings.TrimRight(sourceURL, "/")))
	if err != nil {
		return "", false
	}
	return t.Format(dateLayout), true
}

func formatHealthDay(day, today string) string {
	t, err := time.Parse(dateLayout, day)
	if err != nil {
		return day
	}
	label := t.Format("Mon Jan 2")
	switch day {
	case today:
		return "today (" + label + ")"
	case Yesterday(today):
		return "yesterday (" + label + ")"
	}
	return label
}

// AlertTitle heads the admins' warning about the minis.
const AlertTitle = "Late Edition needs a look"

// RunHealth checks the minis and, if something's wrong, has notify tell the admins: at
// most once a day across every server, so the cron tick and the background check don't
// both send it.
func RunHealth(ctx context.Context, db *sql.DB, now time.Time, syncOn bool, notify func([]string) error) error {
	problems, err := CheckHealth(ctx, db, now, syncOn)
	if err != nil || len(problems) == 0 {
		return err
	}
	res, err := db.ExecContext(ctx,
		`INSERT INTO crossword_alerts (day, problems) VALUES (?, ?) ON CONFLICT (day) DO NOTHING`,
		DayFor(now), strings.Join(problems, "\n"))
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		return err
	}
	return notify(problems)
}
