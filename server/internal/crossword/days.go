package crossword

import "time"

// A mini can be played on its own day and the day after: today's and yesterday's are open,
// and anything older is over. "Today" is the Daily Doodle's day (see DayFor), so the mini
// turns over with the doodle's prompt.

// Yesterday is the day before a day.
func Yesterday(day string) string {
	t, err := time.Parse(dateLayout, day)
	if err != nil {
		return ""
	}
	return t.AddDate(0, 0, -1).Format(dateLayout)
}

// Playable says whether a day's mini can still be played, given today: today's or
// yesterday's.
func Playable(day, today string) bool {
	return day == today || day == Yesterday(today)
}
