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
	NYTDate string     `json:"nytDate"`
	PlayDay string     `json:"playDay"`
	Width   int        `json:"width"`
	Height  int        `json:"height"`
	Grid    []string   `json:"grid"`
	Clues   []ViewClue `json:"clues"`
	Author  string     `json:"author"`
	Solve   *Solve     `json:"solve"`
}

// NewView pairs each of the grid's words with its clue: across first, then down, each
// in number order.
func NewView(p Puzzle, solve *Solve) (View, error) {
	playDay, err := PlayDayFor(p.NYTDate)
	if err != nil {
		return View{}, err
	}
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
	return View{p.NYTDate, playDay, p.Width(), p.Height(), p.Grid, clues, p.Author, solve}, nil
}

// DayView is an archive day with the day it's played here (src/mini/types.ts MiniArchiveDay).
type DayView struct {
	ArchiveDay
	PlayDay string `json:"playDay"`
}

// NewDayViews adds each archive day's play day.
func NewDayViews(days []ArchiveDay) ([]DayView, error) {
	views := make([]DayView, 0, len(days))
	for _, d := range days {
		playDay, err := PlayDayFor(d.NYTDate)
		if err != nil {
			return nil, err
		}
		views = append(views, DayView{d, playDay})
	}
	return views, nil
}
