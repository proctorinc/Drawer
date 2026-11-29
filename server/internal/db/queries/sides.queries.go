package queries

import "fmt"

// Side names, as a submission's side reads in JSON (models.UserPromptSubmission.Side)
const (
	SideSanta  = "santa"
	SideGrinch = "grinch"
)

// onGrinchSide is a SQL condition on a user_submissions row s and its daily_prompts row dp:
// drawn on the Grinch's side of a day with sides. A pledge is locked in once the day is drawn,
// so it says which side the drawing is.
func onGrinchSide(s, dp string) string {
	return fmt.Sprintf(`(%[2]s.grinch_prompt IS NOT NULL AND EXISTS (
		SELECT 1 FROM judge_pledges jp WHERE jp.user_id = %[1]s.user_id AND jp.day = %[1]s.day AND jp.joined = 1))`, s, dp)
}

// SidePrompt is the SQL for the prompt submission s was drawn to: its side's, on a day with
// sides. dp is the day's daily_prompts row.
func SidePrompt(s, dp string) string {
	return fmt.Sprintf(`CASE WHEN %s THEN %s.grinch_prompt ELSE %[2]s.prompt END`, onGrinchSide(s, dp), dp)
}

// SideColors is SidePrompt for the colors.
func SideColors(s, dp string) string {
	return fmt.Sprintf(`CASE WHEN %s THEN %s.grinch_colors ELSE %[2]s.colors END`, onGrinchSide(s, dp), dp)
}

// SideOf is the SQL for which side submission s was drawn on (SideSanta or SideGrinch), or
// NULL on a day without sides.
func SideOf(s, dp string) string {
	return fmt.Sprintf(`CASE WHEN %[2]s.grinch_prompt IS NULL THEN NULL WHEN %[1]s THEN '%[3]s' ELSE '%[4]s' END`,
		onGrinchSide(s, dp), dp, SideGrinch, SideSanta)
}
