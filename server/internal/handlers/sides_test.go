package handlers

import (
	"drawer-service-backend/internal/db/models"
	"testing"
)

// On a day with sides, the player draws their side's prompt, and sees both
func TestDailyPromptServesYourSide(t *testing.T) {
	prompt := models.DailyPrompt{
		Day: "2026-11-29", Prompt: "a tree", Colors: []string{"#fff"},
		Grinch: &models.PromptSide{Prompt: "a wrecked tree", Colors: []string{"#000"}},
	}
	yes, no := true, false

	if r := newDailyPromptResponse(prompt, false, &yes); r.Prompt != "a wrecked tree" || r.Colors[0] != "#000" || r.Side != "grinch" {
		t.Errorf("joined him: %+v", r)
	}
	for _, pledge := range []*bool{&no, nil} {
		r := newDailyPromptResponse(prompt, false, pledge)
		if r.Prompt != "a tree" || r.Colors[0] != "#fff" || r.Sides == nil || r.Sides.Grinch.Prompt != "a wrecked tree" {
			t.Errorf("pledge %v: %+v", pledge, r)
		}
	}
	if r := newDailyPromptResponse(prompt, false, nil); r.Side != "" {
		t.Errorf("no pick yet, but side = %q", r.Side)
	}
	prompt.Grinch = nil
	if r := newDailyPromptResponse(prompt, false, &yes); r.Sides != nil || r.Side != "" || r.Prompt != "a tree" {
		t.Errorf("a day without sides: %+v", r)
	}
}
