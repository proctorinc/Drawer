package models

import (
	"encoding/json"
	"time"
)

// AIPersonality is an AI judge's character: who it is, how it talks and what it scores.
type AIPersonality struct {
	ID           string  `json:"id"`
	Slug         string  `json:"slug"`
	Name         string  `json:"name"`
	Bio          string  `json:"bio"`          // A sentence or two about them, shown when players tap their face
	SystemPrompt string  `json:"systemPrompt"` // Its character, as instructions to the model
	AvatarURL    string  `json:"avatarUrl"`
	Decoration   string  `json:"decoration"` // An AI-only decoration id the frontend draws, or ""
	IsDefault    bool    `json:"isDefault"`  // Judges every day no event judge covers
	EventID      *string `json:"eventId"`    // Judges instead of the default while this event runs
	Enabled      bool    `json:"enabled"`
	// Its criteria measure faults (gloom, mess, missing the prompt), so the better the doodle,
	// the lower its scores; a 0 is the best a doodle can do. Players aren't told.
	ScoresBackwards bool `json:"scoresBackwards"`
	// Has players pick a side before drawing (the Grinch): his, or Santa's. On a day with
	// sides (models.DailyPrompt.Grinch), each side draws its own prompt and is scored on its
	// own criteria.
	PicksSides bool `json:"picksSides"`
	// How kind the judge is: the lowest score a real attempt gets from it, 1 (no kinder than
	// fair) up to MaxAIScoreFloor. Scores in between stretch up to fit, so a 10 stays as rare.
	// A judge that scores backwards ignores it.
	ScoreFloor float64 `json:"scoreFloor"`
	// Its own criteria, at most MaxAICriteria; none means one gut-feeling score. Every judge
	// also scores the prompt (PromptCriterion), so players see ScoredCriteria.
	Criteria []AICriterion `json:"criteria"`
	// What it scores instead for doodles drawn on the Grinch's side (PicksSides); edited only
	// by migrations
	GrinchCriteria []AICriterion `json:"grinchCriteria,omitempty"`
	CreatedAt      time.Time     `json:"createdAt"`
}

// ForSide is the judge as it scores a doodle drawn on a side: with its Grinch-side criteria
// when the artist joined him (joined true), else as it is.
func (p AIPersonality) ForSide(joined *bool) AIPersonality {
	if !p.PicksSides || joined == nil || !*joined || len(p.GrinchCriteria) == 0 {
		return p
	}
	p.Criteria = p.GrinchCriteria
	return p
}

// MaxAICriteria is how many criteria of its own a judge can score, besides the prompt.
const MaxAICriteria = 2

// MaxAIScoreFloor is the kindest a judge can be (AIPersonality.ScoreFloor).
const MaxAIScoreFloor = 6

// PromptCriterionID is the id of the criterion every judge scores: how well a doodle shows the
// day's prompt.
const PromptCriterionID = "prompt"

// GutCriterionID is the id of the one score a judge without criteria of its own gives.
const GutCriterionID = "overall"

// PromptCriterion is how this judge scores the prompt. A judge that scores backwards counts
// a spoiled prompt as a fault, so its prompt score runs the other way too.
func (p AIPersonality) PromptCriterion() AICriterion {
	if p.ScoresBackwards {
		return AICriterion{
			ID:          PromptCriterionID,
			Name:        "spoiled",
			Description: "How thoroughly it ruins the prompt. He loves a spoiled surprise, so nail the prompt to really steam him.",
			ImageURL:    "/reactions/gift.svg",
		}
	}
	return AICriterion{
		ID:          PromptCriterionID,
		Name:        "the prompt",
		Description: "How well it shows today's prompt. Every part you get across counts, so missing a bit only costs a little.",
		ImageURL:    "/reactions/bullseye.png",
	}
}

// ScoredCriteria is everything the judge scores, in order: the prompt, then its own criteria
// (or its gut feeling, when it has none). A doodle's score is their average.
func (p AIPersonality) ScoredCriteria() []AICriterion {
	own := p.Criteria
	if len(own) == 0 {
		own = []AICriterion{{ID: GutCriterionID, Name: "gut feeling", Description: "The judge's overall take on the drawing.", ImageURL: "/reactions/thinking.png"}}
	}
	return append([]AICriterion{p.PromptCriterion()}, own...)
}

// AIScoreMax is what every AI score is out of: the overall score and each criterion's.
const AIScoreMax = 10

// AICriterion is one thing a judge scores on its own, like "christmas spirit".
type AICriterion struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"` // Tells the model (and players) what it measures
	ImageURL    string `json:"imageUrl"`    // Artwork shown next to its score
}

// AIReviewStatus is where a review is: being written, written, or given up on.
type AIReviewStatus string

const (
	AIReviewPending AIReviewStatus = "pending"
	AIReviewDone    AIReviewStatus = "done"
	AIReviewFailed  AIReviewStatus = "failed"
)

// AIJudge is the public face of a personality, as players see it next to a review.
type AIJudge struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Bio        string `json:"bio"`
	AvatarURL  string `json:"avatarUrl"`
	Decoration string `json:"decoration"`
	// Scores faults, so its scores earn nothing (no XP bonus, gold frame or score achievements)
	ScoresBackwards bool `json:"scoresBackwards,omitempty"`
	// Has players pick a side before drawing (AIPersonality.PicksSides)
	PicksSides bool `json:"picksSides,omitempty"`
}

// Judge is the personality's public face, as players see it.
func (p AIPersonality) Judge() AIJudge {
	return AIJudge{ID: p.ID, Name: p.Name, Bio: p.Bio, AvatarURL: p.AvatarURL, Decoration: p.Decoration, ScoresBackwards: p.ScoresBackwards, PicksSides: p.PicksSides}
}

// AICriterionScore is a criterion as it was when the doodle was judged, and its score
// (out of AIScoreMax, to one decimal).
type AICriterionScore struct {
	AICriterion
	Score float64 `json:"score"`
}

// AIReview is an AI judge's score and comment on a doodle.
type AIReview struct {
	SubmissionID string             `json:"submissionId"`
	Judge        AIJudge            `json:"judge"`
	Status       AIReviewStatus     `json:"status"`
	Score        *float64           `json:"score"` // Out of AIScoreMax, to one decimal; unset until done
	Criteria     []AICriterionScore `json:"criteria"`
	Comment      string             `json:"comment"`
	CreatedAt    time.Time          `json:"createdAt"`
	// The artist has heard it (its dialogue played); set on activity rows only
	Heard bool `json:"heard,omitempty"`
	// Admin-only details
	Model string `json:"-"`
	Error string `json:"-"`
}

// AITips are how the artist could draw a doodle better next time, in plain words, as the judge
// that reviewed it sees it. Only the artist sees them.
type AITips struct {
	Judge   []string `json:"judge"`   // For what that judge scores
	General []string `json:"general"` // For drawing well and showing the prompt
	// For a bigger extra quality bonus; "" on doodles judged before it was asked for
	Quality string `json:"quality,omitempty"`
}

// AIPromptPart is one part of the day's prompt (a thing, character, action, quality or
// setting it names), what a doodle needs to get it across, and whether this one did.
type AIPromptPart struct {
	Part       string `json:"part"`       // e.g. "stuck"
	LookingFor string `json:"lookingFor"` // e.g. "a sign it can't get out, like legs kicking"
	Found      string `json:"found"`      // What in the drawing shows it, or ""
	Shown      bool   `json:"shown"`
}

// AIExtra is one piece of extra quality a doodle pulled off, from the judges' hidden checklist
// (ai.ExtraQuality), and the element in the drawing that shows it.
type AIExtra struct {
	ID    string `json:"id"`
	Where string `json:"where"`
}

// AIReply is something a judge said in a doodle's comments after its review, written when an
// admin asked for it.
type AIReply struct {
	ID        string    `json:"id"`
	Judge     AIJudge   `json:"judge"`
	Text      string    `json:"text"`
	CreatedAt time.Time `json:"createdAt"`
}

// AISwingTier is how often a kind of swing happens and how many points it moves every score.
type AISwingTier struct {
	Kind   string  `json:"kind"`
	Chance float64 `json:"chance"`
	Min    float64 `json:"min"`
	Max    float64 `json:"max"`
}

// AISwingRoll is how a review's random swing was rolled, kept so admins can check the dice.
type AISwingRoll struct {
	// 0..1, walked through the tiers rarest first: under a tier's chance lands it, else that
	// chance is taken off and the next tier is tried
	Roll  float64       `json:"roll"`
	Tiers []AISwingTier `json:"tiers"` // The odds when it was rolled
	// Only for a swing: 0..1, where in the tier's range the points landed
	Size float64 `json:"size"`
	// Only for a swing: hated (points taken off), for a judge that scores backwards, or
	// loved. Before swings only helped, this was a coin flip.
	Hates bool `json:"hates"`
}

// AICall is one request to the model during a judge run, exactly as it was sent and answered.
// A run makes three: "evaluate" reads and scores the doodle while "quality" rates its craft
// without the prompt, then "comment" writes the judge's comment from both.
type AICall struct {
	Step    string `json:"step"`             // evaluate, quality or comment
	System  string `json:"system"`           // The system prompt
	Message string `json:"message"`          // The user message sent with it
	Image   bool   `json:"image"`            // The doodle went along with the message
	Detail  string `json:"detail,omitempty"` // How closely the model looked at it: low or high
	// How much the answer was let vary; unset for the model's default
	Temperature *float64        `json:"temperature,omitempty"`
	Schema      json.RawMessage `json:"schema,omitempty"` // The JSON schema the answer had to fit
	Answer      string          `json:"answer"`           // The raw answer, as it came back
	Error       string          `json:"error,omitempty"`  // Why this call failed, when it did
	// How long the model took to answer
	DurationMS int64 `json:"durationMs"`
}

// AIScoreBreakdown is how a judge's answer became its scores, step by step.
type AIScoreBreakdown struct {
	// What the judge was told along with the doodle, and its answer. Only runs from before
	// judging took two calls have these; newer runs keep every call in full instead.
	Message string `json:"message,omitempty"`
	Answer  string `json:"answer,omitempty"`
	// The overall score the judge gave, and fitted to 1..AIScoreMax. It's replaced by the
	// average of the criteria (which, for a judge without criteria of its own, include it).
	GivenScore  float64           `json:"givenScore"`
	FittedScore float64           `json:"fittedScore"`
	Criteria    []AICriterionStep `json:"criteria,omitempty"`
	// The overall score (the criteria's average, plus ExtraBonus) before any effort penalty
	BeforeEffort float64 `json:"beforeEffort"`
	// The judge's 0..10 rating of the extra quality it pulled off (ai.ExtraQuality), and what
	// that added to the overall score (ai.ExtraBonus), already in BeforeEffort. Runs from
	// before it was rated have neither.
	ExtraQuality *float64 `json:"extraQuality,omitempty"`
	ExtraBonus   float64  `json:"extraBonus,omitempty"`
	// The judge's kindness (AIPersonality.ScoreFloor) as applied: 1 when it wasn't (little
	// effort, or a judge that scores backwards); unset on runs from before judges had it
	ScoreFloor float64 `json:"scoreFloor,omitempty"`
	// What the judge said would have raised the overall score; only judges without criteria
	// give one (with criteria, each criterion has its own). Admin-only.
	Improve string `json:"improve,omitempty"`
}

// AICriterionStep is one criterion's score, from the judge's answer to the final score.
type AICriterionStep struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Given   float64 `json:"given"`             // As the judge gave it
	Skipped bool    `json:"skipped,omitempty"` // The judge left it out, so it got half marks
	Fitted  float64 `json:"fitted"`            // Rounded to one decimal and kept to 1..AIScoreMax
	// Stretched up by the judge's kindness (AIScoreBreakdown.ScoreFloor); unset on older runs
	Curved  float64 `json:"curved,omitempty"`
	Score   float64 `json:"score"`             // After the kindness (or, on older runs, the prompt bonus) and swing
	Improve string  `json:"improve,omitempty"` // What the judge said would have raised it; admin-only
}
