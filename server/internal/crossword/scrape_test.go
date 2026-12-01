package crossword

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
)

func TestParseDayPage(t *testing.T) {
	page, err := os.ReadFile("testdata/day.html")
	if err != nil {
		t.Fatal(err)
	}
	across, down, err := parseDayPage(string(page))
	if err != nil {
		t.Fatal(err)
	}
	if len(across) != 5 || len(down) != 5 {
		t.Fatalf("got %d across and %d down, want 5 and 5", len(across), len(down))
	}
	want := clueLink{"Garden ___ (hose’s home)", "https://answers.example.com/puzzles/10-30-26/garden-___-hoses-home"}
	if across[4] != want {
		t.Errorf("last across is %+v, want %+v", across[4], want)
	}
	if down[0].text != "Fuzzy fruit" || down[4].text != "Tic-tac-___" {
		t.Errorf("down runs %q to %q", down[0].text, down[4].text)
	}
}

func TestParseDayPageWithoutClues(t *testing.T) {
	if _, _, err := parseDayPage("<html>Page not found</html>"); err == nil {
		t.Error("want an error")
	}
}

func TestParseCluePage(t *testing.T) {
	page, err := os.ReadFile("testdata/clue.html")
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name, page string
		want       []string
	}{
		{"saved page", string(page), []string{"BAT"}},
		{"several, normalised", `<ul class="words_block"><li>bat</li><li>B-A-T</li><li>ST. LOUIS</li></ul>`, []string{"BAT", "STLOUIS"}},
		{"only the FAQ", `<div>The correct answer to the crossword clue &#8220;What is a bat?&#8221; is BAT. </div>`, []string{"BAT"}},
		{"FAQ in JSON-LD", `"text":"The correct answer to the crossword clue \"Is it?\" is BAT. "`, []string{"BAT"}},
		{"no answer on the page", `<ul class="words_block"></ul>`, nil},
	}
	for _, tc := range cases {
		if got := parseCluePage(tc.page); !slices.Equal(got, tc.want) {
			t.Errorf("%s: got %v, want %v", tc.name, got, tc.want)
		}
	}
}

// A 2x2 mini, AB over CD, served the way the answer site lays it out. Play day April 4 is
// the site's page for 30 days earlier, March 5.
func TestFetch(t *testing.T) {
	answers := map[string]string{"a1": "AB", "a2": "CD", "d1": "AC", "d2": "BD"}
	requests := 0
	failedOnce := false
	var server *httptest.Server
	server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		if r.Header.Get("User-Agent") == "" {
			t.Error("no User-Agent")
		}
		path := strings.TrimPrefix(r.URL.Path, "/puzzles/")
		day, clue, _ := strings.Cut(path, "/")
		if day != "3-5-24" {
			http.NotFound(w, r)
			return
		}
		switch {
		case clue == "":
			link := func(slug, text string) string {
				return fmt.Sprintf(`<div class="tips_block"><a href="%s/puzzles/3-5-24/%s">%s</a></div>`, server.URL, slug, text)
			}
			fmt.Fprint(w, `<div class="across">ACROSS</div>`+link("a1", "First &amp; foremost")+link("a2", "Second")+
				`<div class="ad"></div><div class="down">DOWN</div>`+link("d1", "Third")+link("d2", "Fourth"))
		case clue == "d1" && !failedOnce:
			failedOnce = true
			http.Error(w, "busy", http.StatusServiceUnavailable)
		default:
			fmt.Fprintf(w, `<ul class="words_block"><li>%s</li></ul>`, answers[clue])
		}
	}))
	defer server.Close()

	src := &Scraper{baseURL: server.URL + "/puzzles", client: server.Client()}
	// Four weeks after it was published, on the same weekday: Tue 3-5-24 plays Tue 4-2-24
	p, err := src.Fetch(context.Background(), "2024-04-02")
	if err != nil {
		t.Fatal(err)
	}
	if p.Day != "2024-04-02" || !slices.Equal(p.Grid, []string{"AB", "CD"}) {
		t.Errorf("day %s, grid %v", p.Day, p.Grid)
	}
	if p.Clues[0] != (Clue{Across, 1, "First & foremost"}) {
		t.Errorf("first clue %+v", p.Clues[0])
	}
	if p.SourceURL != server.URL+"/puzzles/3-5-24" {
		t.Errorf("source %s", p.SourceURL)
	}
	if requests != 6 {
		t.Errorf("%d requests, want 6: the day, four clues and one retry", requests)
	}

	if _, err := src.Fetch(context.Background(), "2024-04-05"); err == nil || !strings.Contains(err.Error(), "404") {
		t.Errorf("missing day: got %v", err)
	}

	// A stand-in a year of weeks back is the same weekday: Tue 4-1-25 falls back to 3-5-24
	stand, err := src.FetchYearsBack(context.Background(), "2025-04-01", 1)
	if err != nil || stand.Day != "2025-04-01" || stand.SourceURL != server.URL+"/puzzles/3-5-24" {
		t.Errorf("stand-in: %v %s %s", err, stand.Day, stand.SourceURL)
	}
}

func TestSameSiteRefusesOtherSites(t *testing.T) {
	if _, err := sameSite("https://answers.example.com/puzzles/3-5-24", "https://example.com/x"); err == nil {
		t.Error("want an error")
	}
	got, err := sameSite("https://answers.example.com/puzzles/3-5-24", "/puzzles/3-5-24/clue")
	if err != nil || got != "https://answers.example.com/puzzles/3-5-24/clue" {
		t.Errorf("got %q, %v", got, err)
	}
}
