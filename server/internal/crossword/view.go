package crossword

// ViewClue is a clue with where its word sits in the grid.
type ViewClue struct {
	Direction Direction `json:"direction"`
	Number    int       `json:"number"`
	Text      string    `json:"text"`
	Row       int       `json:"row"`
	Col       int       `json:"col"`
	Length    int       `json:"length"`
}

// View is a puzzle as the player gets it (src/mini/types.ts MiniPuzzle).
type View struct {
	Day     string     `json:"day"`
	Special bool       `json:"special"`
	Width   int        `json:"width"`
	Height  int        `json:"height"`
	Grid    []string   `json:"grid"`
	Clues   []ViewClue `json:"clues"`
	Details
	Solve *Solve `json:"solve"`
	// Still open to play: today's or yesterday's (set by the handler, which knows today)
	Playable bool `json:"playable"`
}

// NewView pairs each of the grid's words with its clue: across first, then down, each
// in number order.
func NewView(p Puzzle, solve *Solve) View {
	type key struct {
		dir Direction
		num int
	}
	texts := map[key]string{}
	for _, c := range p.Clues {
		texts[key{c.Direction, c.Number}] = c.Text
	}
	entries := p.Entries()
	clues := make([]ViewClue, 0, len(entries))
	for _, dir := range []Direction{Across, Down} {
		for _, e := range entries {
			if e.Direction == dir {
				clues = append(clues, ViewClue{dir, e.Number, texts[key{dir, e.Number}], e.Row, e.Col, len(e.Answer)})
			}
		}
	}
	return View{p.Day, IsSpecial(p.Day), p.Width(), p.Height(), p.Grid, clues, p.Details, solve, false}
}
