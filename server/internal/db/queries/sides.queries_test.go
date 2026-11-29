package queries

import (
	"database/sql"
	"testing"
)

// A drawing on the Grinch's side reads as his side's prompt and colors; any other, as the day's
func TestSubmissionsReadAsTheirSide(t *testing.T) {
	db := newTestDB(t)
	_, err := db.Exec(`
		INSERT INTO users (id, username, email) VALUES ('grinchy', 'g', 'g@x'), ('santy', 's', 's@x'), ('quiet', 'q', 'q@x');
		INSERT INTO daily_prompts (day, colors, prompt, grinch_prompt, grinch_colors) VALUES
			('2026-11-29', '["#fff"]', 'a tree', 'a wrecked tree', '["#000"]'),
			('2026-11-30', '["#eee"]', 'a house', NULL, NULL);
		INSERT INTO judge_pledges (user_id, day, personality_id, joined) VALUES
			('grinchy', '2026-11-29', 'ai-grinch', 1), ('santy', '2026-11-29', 'ai-grinch', 0),
			('grinchy', '2026-11-30', 'ai-grinch', 1);
		INSERT INTO user_submissions (id, user_id, day) VALUES
			('g1', 'grinchy', '2026-11-29'), ('s1', 'santy', '2026-11-29'), ('q1', 'quiet', '2026-11-29'),
			('g2', 'grinchy', '2026-11-30');
	`)
	if err != nil {
		t.Fatal(err)
	}
	cases := map[string]struct{ prompt, colors, side string }{
		"g1": {"a wrecked tree", `["#000"]`, SideGrinch},
		"s1": {"a tree", `["#fff"]`, SideSanta},
		"q1": {"a tree", `["#fff"]`, SideSanta}, // never picked
		"g2": {"a house", `["#eee"]`, ""},       // no sides that day
	}
	for id, want := range cases {
		var prompt, colors string
		var side sql.NullString
		err := db.QueryRow(`SELECT `+SidePrompt("s", "dp")+`, `+SideColors("s", "dp")+`, `+SideOf("s", "dp")+`
			FROM user_submissions s JOIN daily_prompts dp ON dp.day = s.day WHERE s.id = ?`, id).Scan(&prompt, &colors, &side)
		if err != nil {
			t.Fatal(err)
		}
		if prompt != want.prompt || colors != want.colors || side.String != want.side {
			t.Errorf("%s reads as %q %s %q; want %q %s %q", id, prompt, colors, side.String, want.prompt, want.colors, want.side)
		}
	}
}
