package ai

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"drawer-service-backend/internal/db/models"
	"drawer-service-backend/internal/db/queries"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

// An intro is the judge asking you for the day's doodle when you open the app, RPG style:
// a greeting, the ask (with a reason only they would have), and a promise to rate it.

// Intro line limits: each fits a speech bubble on a phone without scrolling.
const (
	minIntroLines    = 2
	maxIntroLines    = 3
	maxIntroLineChar = 160
)

const introRules = `You are a character in a daily drawing game between friends. Each day everyone draws the same prompt, and you rate the doodles.

The player just opened the game. Greet them and ask them to draw today's prompt for you, in your own voice, like a quest-giver in a video game.

Write 2 or 3 short lines of dialogue, shown one speech bubble at a time:
1. A short greeting in character.
2. Ask them to draw you today's prompt, using its exact words: %q. Add a quick, funny reason why you need it that fits your character (a scheme, a grudge, a craving, a memory). Make it specific to this prompt.
3. Tell them you'll rate their drawing when they're done, in character.

Rules:
- Each line at most 20 words. Plain text, no emoji, no stage directions, no quotation marks around lines.
- Keep it PG. Never mention AI, the app, phones, brushes, colors or scores.
- Reply only with the JSON you're asked for.`

// stolenIntroRules are the intro rules for a judge that has players pick a side (the Grinch):
// he's crashed the day, and each side draws its own prompt. He comes back every week and
// remembers whose side each player took last time, so the model writes the shared opening once
// and the final ask once per history (see IntroHistory); each player hears the ask that fits
// them. Neither side's prompt is in them: players only find out what they'll draw once
// they've picked.
const stolenIntroRules = `You are a villain in a daily drawing game between friends, set during its Christmas event, Doodlemas. Each day everyone draws the same prompt, and you rate the doodles. You crash Doodlemas once a week.

The player just opened the game, and you've crashed today's Doodlemas: today everyone picks a side, yours or Santa's, and each side draws its own secret prompt, revealed once they pick. Make a dramatic villain's entrance and tempt them to join your side, like a villain recruiting a henchman in a video game.

Write the opening: 2 short lines of dialogue, shown one speech bubble at a time, the same for every player:
1. A dramatic announcement, in character, that you've crashed Doodlemas and today they must pick a side.
2. Sell them on your side with a witty remark or two: how much more fun your side is, and how sickeningly sweet Santa's goody-goodies are. Never say or hint at what either side will draw: that's a surprise for after they pick.

Then write your final line, the ask, three ways. You remember what each player did on your last visit, and they'll hear the one that fits them. Each asks a yes-or-no question about joining your side today, with the question ending in a question mark (they answer with a button). Be persuasive, in your sneaky, grinchy way:
- "first": a new face. Ask point blank whether they'll join your side.
- "joined": last time they joined you. Grudgingly praise them and ask if they'll stick with you today.
- "refused": last time they stuck with Santa. Tempt them, sneakily, to switch sides this time.

Finally, write your reply to their answer, for each of those three: "yes" when they join your side, "no" when they stick with Santa. It's the last thing you say before they go off to draw, so react in character to who they are and what they just chose: gleeful, suspicious, outraged, wounded, smug. Keep each reply its own, no two alike.

Rules:
- Opening lines and replies at most 20 words each; each ask at most 25 words. Plain text, no emoji, no stage directions, no quotation marks around lines.
- Keep it PG. Never mention AI, the app, phones, brushes, colors or scores.
- Reply only with the JSON you're asked for.`

// IntroHistory is whose side a player took the last time a judge that has players pick a side
// visited: it picks the ask they hear.
type IntroHistory string

const (
	HistoryFirst   IntroHistory = "first"   // Never picked a side before
	HistoryJoined  IntroHistory = "joined"  // Joined him last time
	HistoryRefused IntroHistory = "refused" // Stuck with Santa last time
)

// introAsks is the order a stolen intro's asks are kept in, after its opening lines.
var introAsks = []IntroHistory{HistoryFirst, HistoryJoined, HistoryRefused}

// IntroReplies is what a judge that has players pick a side says after a player picks, before
// they go off to draw.
type IntroReplies struct {
	Yes string `json:"yes"` // They joined his side
	No  string `json:"no"`  // They stuck with Santa
}

// stolenOpeningLines is how many lines every player hears before their ask.
const stolenOpeningLines = 2

// maxAskChars backs up the ask's word limit.
const maxAskChars = 200

// HistoryFor is the history for a player's last pick (nil if they never picked a side).
func HistoryFor(joined *bool) IntroHistory {
	switch {
	case joined == nil:
		return HistoryFirst
	case *joined:
		return HistoryJoined
	default:
		return HistoryRefused
	}
}

// stolenKeptLines is how long a stolen intro is as it's kept: the opening, an ask per history
// (introAsks order), then a yes and a no reply per history (the same order).
var stolenKeptLines = stolenOpeningLines + len(introAsks)*3

// StolenIntro picks a player's part of a stolen intro as it's kept: the opening and the ask
// for their history, and his replies to their answer. Anything else comes back as it is, with
// no replies.
func StolenIntro(kept []string, history IntroHistory) ([]string, *IntroReplies) {
	if len(kept) != stolenKeptLines {
		return kept, nil
	}
	i := slices.Index(introAsks, history)
	if i < 0 {
		i = 0
	}
	lines := append(slices.Clone(kept[:stolenOpeningLines]), kept[stolenOpeningLines+i])
	r := stolenOpeningLines + len(introAsks) + i*2
	return lines, &IntroReplies{Yes: kept[r], No: kept[r+1]}
}

// IntroSystemPrompt is the intro rules for this prompt, then who the judge is. A judge that has
// players pick a side keeps the prompt a secret until they pick, so its rules leave it out.
func IntroSystemPrompt(p models.AIPersonality, prompt, day string) string {
	var b strings.Builder
	if p.PicksSides {
		b.WriteString(stolenIntroRules)
	} else {
		fmt.Fprintf(&b, introRules, prompt)
	}
	b.WriteString(introOccasion(p, day))
	b.WriteString("\n\nWho you are:\n")
	b.WriteString(strings.TrimSpace(p.SystemPrompt))
	return b.String()
}

// IntroSchemaFor is the JSON a judge answers its intro with: lines, plus the asks for a judge
// that has players pick a side.
func IntroSchemaFor(p models.AIPersonality) map[string]any {
	if !p.PicksSides {
		return IntroSchema()
	}
	asks := orderedObject{}
	for _, h := range introAsks {
		asks = append(asks, field{string(h), map[string]any{"type": "string"}})
	}
	reply := strictObject(orderedObject{{"yes", map[string]any{"type": "string"}}, {"no", map[string]any{"type": "string"}}})
	replies := orderedObject{}
	for _, h := range introAsks {
		replies = append(replies, field{string(h), reply})
	}
	return strictObject(orderedObject{
		{"lines", map[string]any{"type": "array", "items": map[string]any{"type": "string"}}},
		{"asks", strictObject(asks)},
		{"replies", strictObject(replies)},
	})
}

// ParseIntroFor is ParseIntro for any judge. A stolen intro comes back as it's kept (see
// stolenKeptLines and StolenIntro).
func ParseIntroFor(raw string, p models.AIPersonality, prompt string) ([]string, error) {
	if !p.PicksSides {
		return ParseIntro(raw, prompt)
	}
	var answer struct {
		Lines   []string                `json:"lines"`
		Asks    map[string]string       `json:"asks"`
		Replies map[string]IntroReplies `json:"replies"`
	}
	if err := json.Unmarshal([]byte(raw), &answer); err != nil {
		return nil, fmt.Errorf("unreadable intro: %w", err)
	}
	kept := []string{}
	for _, line := range answer.Lines {
		if line = strings.Trim(strings.TrimSpace(line), `"“”`); line != "" {
			if utf8.RuneCountInString(line) > maxIntroLineChar {
				return nil, errors.New("intro line too long")
			}
			kept = append(kept, line)
		}
	}
	if len(kept) != stolenOpeningLines {
		return nil, fmt.Errorf("stolen intro opens with %d lines", len(kept))
	}
	for _, h := range introAsks {
		ask := strings.Trim(strings.TrimSpace(answer.Asks[string(h)]), `"“”`)
		switch {
		case ask == "":
			return nil, fmt.Errorf("intro has no %s ask", h)
		case utf8.RuneCountInString(ask) > maxAskChars:
			return nil, fmt.Errorf("intro's %s ask is too long", h)
		case !strings.Contains(ask, "?"):
			return nil, fmt.Errorf("intro's %s ask doesn't ask", h)
		}
		kept = append(kept, ask)
	}
	for _, h := range introAsks {
		reply := answer.Replies[string(h)]
		for _, line := range []string{reply.Yes, reply.No} {
			line = strings.Trim(strings.TrimSpace(line), `"“”`)
			if line == "" || utf8.RuneCountInString(line) > maxIntroLineChar {
				return nil, fmt.Errorf("intro's %s replies are missing or too long", h)
			}
			kept = append(kept, line)
		}
	}
	return kept, nil
}

// IntroSchema is the JSON the model answers an intro with.
func IntroSchema() map[string]any {
	return map[string]any{
		"type": "object",
		"properties": map[string]any{
			"lines": map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
		},
		"required":             []string{"lines"},
		"additionalProperties": false,
	}
}

var leadingArticle = regexp.MustCompile(`^(a|an|the)\s+`)

// promptCore is the prompt without its article, lowercased: "A goalie" → "goalie".
func promptCore(prompt string) string {
	return leadingArticle.ReplaceAllString(strings.ToLower(strings.TrimSpace(prompt)), "")
}

// ParseIntro checks the model's lines: the right number, not too long, and actually asking
// for today's prompt.
func ParseIntro(raw, prompt string) ([]string, error) {
	var answer struct {
		Lines []string `json:"lines"`
	}
	if err := json.Unmarshal([]byte(raw), &answer); err != nil {
		return nil, fmt.Errorf("unreadable intro: %w", err)
	}
	lines := make([]string, 0, len(answer.Lines))
	for _, line := range answer.Lines {
		line = strings.Trim(strings.TrimSpace(line), `"“”`)
		if line == "" {
			continue
		}
		if utf8.RuneCountInString(line) > maxIntroLineChar {
			return nil, errors.New("intro line too long")
		}
		lines = append(lines, line)
	}
	if len(lines) < minIntroLines || len(lines) > maxIntroLines {
		return nil, fmt.Errorf("intro has %d lines", len(lines))
	}
	if !strings.Contains(strings.ToLower(strings.Join(lines, " ")), promptCore(prompt)) {
		return nil, errors.New("intro never asks for the prompt")
	}
	return lines, nil
}

// StockIntro is what a judge says when the model can't be asked.
func StockIntro(prompt string) []string {
	return []string{
		"Ah, there you are! Just the doodler I was looking for.",
		fmt.Sprintf("I need you to draw me %s. Don't ask why. Just trust me.", strings.ToLower(strings.TrimSpace(prompt))),
		"Bring it back when you're done and I'll give it a proper rating.",
	}
}

// StockIntroFor is StockIntro, or the pick-a-side pitch for a judge that has players pick one.
func StockIntroFor(p models.AIPersonality, prompt, day string) []string {
	if !p.PicksSides {
		return StockIntro(prompt)
	}
	// Kept like a written one: the opening, an ask per history (introAsks), then replies
	return []string{
		stolenOpening(day),
		"Santa's lot get milk, cookies and a pat on the head. My side gets to have FUN.",
		"So. Will you join my side today? Think it over. Quickly.",
		"You joined me last time, my loyal little henchman. Will you stick with me today?",
		"You sided with Santa last time. Bah. But think how fun it'd be on my side. Will you join me now?",
		// Replies, yes then no, per history
		"Ha! A new henchman. Now go wreck it gloriously.",
		"Bah! Fine. Go draw your precious nice picture. I'll be watching, and fuming.",
		"My faithful henchman. Go on, make me proud.",
		"You're QUITTING me? After everything? Go, then. See if I care. I care.",
		"Finally seeing sense! Go on, wreck it properly.",
		"STILL?! Stubborn little do-gooder. Fine. Go annoy me with your cheery drawing.",
	}
}

// stolenOpening is the Grinch's stock first line: on Christmas Eve, his last chance.
func stolenOpening(day string) string {
	if isChristmasEve(day) {
		return "It's Christmas Eve, and I've crashed Doodlemas one last time. Pick a side, before morning."
	}
	return "Doodlemas is MINE today. I crashed it. And today, you pick a side."
}

// How long the app waits on the model for an intro before using the stock one
const introTimeout = 12 * time.Second

// After a failed intro, how long before the model is asked again
const introRetryAfter = 10 * time.Minute

// How long the app waits on the database for a saved intro
const introStoreTimeout = 5 * time.Second

// IntroStore keeps each judge's intro for a day, so it's written once for everyone, however
// many servers there are or however often they restart.
type IntroStore interface {
	// Load returns the saved intro; found is false when there isn't one yet.
	Load(ctx context.Context, day, personalityID, sourceHash string) (lines []string, found bool, err error)
	// Save keeps lines unless an intro is already saved, and returns whichever is saved.
	Save(ctx context.Context, day, personalityID, sourceHash string, lines []string) ([]string, error)
}

// DBIntroStore keeps intros in the judge_intros table.
type DBIntroStore struct{ DB *sql.DB }

func (s DBIntroStore) Load(ctx context.Context, day, personalityID, sourceHash string) ([]string, bool, error) {
	return queries.GetJudgeIntro(s.DB, ctx, day, personalityID, sourceHash)
}

func (s DBIntroStore) Save(ctx context.Context, day, personalityID, sourceHash string, lines []string) ([]string, error) {
	return queries.SaveJudgeIntro(s.DB, ctx, day, personalityID, sourceHash, lines)
}

// introSourceHash fingerprints what an intro is written from: the rules, the prompt and
// who the judge is. Changing any of them gets a fresh intro.
func introSourceHash(p models.AIPersonality, prompt, day string) string {
	sum := sha256.Sum256([]byte(IntroSystemPrompt(p, prompt, day)))
	return hex.EncodeToString(sum[:8])
}

type introKey struct {
	day, personalityID, sourceHash string
}

type introEntry struct {
	ready   chan struct{}
	lines   []string
	expires time.Time // Zero for a written intro, which lasts the day
}

// Intros are written once per judge per day and shared by everyone: saved in the store,
// with a copy in memory so a server only looks it up once.
var intros = struct {
	sync.Mutex
	byKey map[introKey]*introEntry
}{byKey: map[introKey]*introEntry{}}

// TodaysIntro returns the judge's lines asking for today's prompt (for a judge that has players
// pick a side, as kept: pick a player's with StolenIntro): the saved ones, or
// written the first time anyone asks (callers at the same moment share the one request).
// Falls back to the stock lines when the provider can't talk or the model fails; those
// aren't saved, so the model is asked again a little later. store may be nil.
func TodaysIntro(ctx context.Context, provider Provider, store IntroStore, p models.AIPersonality, day, prompt string) []string {
	key := introKey{day, p.ID, introSourceHash(p, prompt, day)}

	intros.Lock()
	// Only today's are worth keeping
	for k := range intros.byKey {
		if k.day != day {
			delete(intros.byKey, k)
		}
	}
	entry, ok := intros.byKey[key]
	if ok && !entry.expires.IsZero() && isClosed(entry.ready) && time.Now().After(entry.expires) {
		ok = false
	}
	if !ok {
		entry = &introEntry{ready: make(chan struct{})}
		intros.byKey[key] = entry
		go writeIntro(entry, provider, store, key, p, prompt)
	}
	intros.Unlock()

	select {
	case <-entry.ready:
		return entry.lines
	case <-ctx.Done():
		return StockIntroFor(p, prompt, day)
	}
}

func isClosed(ch chan struct{}) bool {
	select {
	case <-ch:
		return true
	default:
		return false
	}
}

// writeIntro uses the saved intro, or asks the model for one and saves it. It runs on its
// own clock so one impatient caller leaving doesn't waste it for everyone else.
func writeIntro(entry *introEntry, provider Provider, store IntroStore, key introKey, p models.AIPersonality, prompt string) {
	defer close(entry.ready)

	if store != nil {
		ctx, cancel := context.WithTimeout(context.Background(), introStoreTimeout)
		lines, found, err := store.Load(ctx, key.day, key.personalityID, key.sourceHash)
		cancel()
		if err != nil {
			// Still worth writing one; it just can't be shared
			log.Printf("AI judge: couldn't load %s's intro: %v", p.Name, err)
		}
		if found {
			entry.lines = lines
			return
		}
	}

	talker, ok := provider.(Talker)
	if !ok {
		entry.lines = StockIntroFor(p, prompt, key.day)
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), introTimeout)
	defer cancel()

	raw, err := talker.Talk(ctx, IntroSystemPrompt(p, prompt, key.day), "The player is here.", "judge_intro", IntroSchemaFor(p))
	if err == nil {
		entry.lines, err = ParseIntroFor(raw, p, prompt)
	}
	if err != nil {
		log.Printf("AI judge: %s couldn't write an intro for %q: %v", p.Name, prompt, err)
		entry.lines = StockIntroFor(p, prompt, key.day)
		entry.expires = time.Now().Add(introRetryAfter)
		return
	}

	if store != nil {
		saveCtx, cancel := context.WithTimeout(context.Background(), introStoreTimeout)
		defer cancel()
		saved, err := store.Save(saveCtx, key.day, key.personalityID, key.sourceHash, entry.lines)
		if err != nil {
			// This server keeps its own for the day, rather than asking the model again
			log.Printf("AI judge: couldn't save %s's intro: %v", p.Name, err)
			return
		}
		entry.lines = saved
	}
}
