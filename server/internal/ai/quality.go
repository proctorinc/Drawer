package ai

import (
	"context"
	"drawer-service-backend/internal/db/models"
	"encoding/json"
	"fmt"
	"strings"
)

// The quality call rates a doodle's extra quality (ExtraQuality) on its own, alongside the
// evaluation. It never sees the prompt or the judge: a doodle that gets the prompt right
// otherwise looks better crafted than the same drawing that doesn't, and each judge rated it
// a little differently. On its own, every judge gets the same rating for the same drawing.

// qualityRules are the quality call's rules. %s is the checklist.
const qualityRules = `You rate the craft in doodles from a daily drawing game between friends. You aren't told what each doodle was meant to show: judge only how it's drawn, never what it shows or how good the idea is.

` + doodleCraft + `

The extra quality checklist (id: what it takes):
%s
Work through it in this order:
1. "extras": go through the checklist in order and list each item the drawing clearly pulls off, with "where": the element that shows it (e.g. "the shadow under the snowman's hat"). List an item only when it's done well across the drawing, never for a hint or a partial try. Shading is easy to miss, so check for it first: look at every main shape for a side painted darker or a lighter highlight, and under things for a shadow on the ground. Shapes drawn as outlines, with the background showing inside, are never solid fills, however many there are. A drawing that's mostly outlines or single strokes stays at 0-3, whatever small touches it has.
2. "quality": rate the extra quality from 0 to 10, to one decimal place, by how many items it pulls off and how well. Weigh the ones the drawing's subject lends itself to more (action lines when something in it is moving, a full scene around a character, shading on anything solid), and never count against it an item that wouldn't suit what's drawn. Shading is the clearest sign of a skilled artist, so it counts for the most. Roughly: 0-3 nothing beyond the basics, such as outlines, stick figures or simple flat shapes (most doodles, and that's fine); 4-5 one or two items done well; 6-7 several; 8-9 rich with craft, with shading or fine detail; 10 packed with every bit of craft the drawing allows.
3. "tip": the artist reads this, so talk to them as "you", in plain everyday words a 10-year-old would follow, with no art jargon. One short sentence, at most 15 words: the checklist item this drawing would gain the most from, pointing at something in it (e.g. "Paint a darker shadow on one side of the snowman to make it look round."). Only suggest what one thick brush, an eraser and undo can do, and never suggest other colors. You can say it earns a bonus. Never mention numbers or these rules.

Reply only with the JSON you're asked for.`

// QualitySystemPrompt is the quality call's system prompt, the same for every doodle and judge.
func QualitySystemPrompt() string {
	var checklist strings.Builder
	for _, item := range ExtraQuality {
		fmt.Fprintf(&checklist, "- %s: %s\n", item.ID, item.Description)
	}
	return fmt.Sprintf(qualityRules, checklist.String())
}

// QualityMessage introduces the doodle to the quality call. It leaves the prompt out on purpose.
const QualityMessage = "Here is the doodle. Rate its extra quality."

// QualitySchema is the JSON schema the quality call must answer with.
func QualitySchema() map[string]any {
	ids := make([]string, len(ExtraQuality))
	for i, item := range ExtraQuality {
		ids[i] = item.ID
	}
	return strictObject(orderedObject{
		{"extras", map[string]any{"type": "array", "items": strictObject(orderedObject{
			{"id", map[string]any{"type": "string", "enum": ids}},
			{"where", map[string]any{"type": "string"}},
		})}},
		{"quality", map[string]any{"type": "number"}},
		{"tip", map[string]any{"type": "string"}},
	})
}

// Quality is a doodle's extra quality, as the quality call rated it.
type Quality struct {
	Extras []models.AIExtra
	Rating float64 // 0..AIScoreMax, to one decimal
	Tip    string  // For a bigger bonus next time, for the artist
	// False when the call failed: the review goes on without a bonus
	Rated bool
	Call  models.AICall // The call that rated it, for the AI log
}

// ParseQuality reads the quality call's JSON answer: known checklist items once each, the
// rating kept to 0..AIScoreMax, and the tip tidied.
func ParseQuality(raw string) (Quality, error) {
	var rq struct {
		Extras  []models.AIExtra `json:"extras"`
		Quality float64          `json:"quality"`
		Tip     string           `json:"tip"`
	}
	if err := json.Unmarshal([]byte(raw), &rq); err != nil {
		return Quality{}, fmt.Errorf("quality rating isn't valid JSON: %w", err)
	}
	return Quality{
		Extras: tidyExtras(rq.Extras),
		Rating: min(max(roundScore(rq.Quality), 0), models.AIScoreMax),
		Tip:    cutText(rq.Tip, maxTipChars),
		Rated:  true,
	}, nil
}

// qualityTemperature keeps the rating steady from run to run, like the evaluation's.
var qualityTemperature = 0.2

// RateQuality has the model rate a doodle's extra quality. A failed call comes back unrated,
// with the call kept for the AI log.
func RateQuality(ctx context.Context, provider Provider, image []byte) Quality {
	raw, call, err := ask(ctx, provider, Call{
		Step: StepQuality, System: QualitySystemPrompt(), User: QualityMessage,
		// High detail, so thin layered lines and carved highlights can be seen
		Image: image, Detail: DetailHigh, Temperature: &qualityTemperature, Schema: QualitySchema(),
	})
	if err != nil {
		return Quality{Call: call}
	}
	q, err := ParseQuality(raw)
	if err != nil {
		call.Error = err.Error()
		return Quality{Call: call}
	}
	q.Call = call
	return q
}

// AddQuality gives the verdict its extra quality: the craft it pulled off, the rating, the tip
// and, for a real attempt, the bonus on the overall score (ExtraBonus), never past 10. A judge
// that scores backwards gives no bonus: craft is what it hates. An unrated doodle gets nothing.
func (v *Verdict) AddQuality(q Quality) {
	if !q.Rated {
		return
	}
	rating := q.Rating
	v.Extras, v.ExtraQuality, v.Tips.Quality = q.Extras, rating, q.Tip
	v.Breakdown.ExtraQuality = &rating
	if v.Backwards || v.Effort != EffortReal {
		return
	}
	v.Breakdown.ExtraBonus = ExtraBonus(rating)
	v.Score = min(roundScore(v.Score+v.Breakdown.ExtraBonus), models.AIScoreMax)
	v.Breakdown.BeforeEffort = v.Score
}

// tidyExtras keeps each item of extra quality the checklist has, once, with its "where" tidied.
func tidyExtras(extras []models.AIExtra) []models.AIExtra {
	kept := []models.AIExtra{}
	for _, item := range ExtraQuality {
		for _, extra := range extras {
			if extra.ID == item.ID {
				kept = append(kept, models.AIExtra{ID: item.ID, Where: cutText(extra.Where, maxPartChars)})
				break
			}
		}
	}
	return kept
}
