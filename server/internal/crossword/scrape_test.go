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
	page, err := os.ReadFile("testdata/nytminicrossword-day.html")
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
	want := clueLink{"Skeleton ___ (super’s item)", "https://nytminicrossword.com/nyt-mini-crossword/10-30-26/skeleton-___-supers-item"}
	if across[4] != want {
		t.Errorf("last across is %+v, want %+v", across[4], want)
	}
	if down[0].text != "Celebrity chef Flay" || down[4].text != "Tik___" {
		t.Errorf("down runs %q to %q", down[0].text, down[4].text)
	}
}

func TestParseDayPageWithoutClues(t *testing.T) {
	if _, _, err := parseDayPage("<html>Page not found</html>"); err == nil {
		t.Error("want an error")
	}
}

func TestParseCluePage(t *testing.T) {
	page, err := os.ReadFile("testdata/nytminicrossword-clue.html")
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

// A 2x2 mini, AB over CD, served the way nytminicrossword.com lays it out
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
		path := strings.TrimPrefix(r.URL.Path, "/nyt-mini-crossword/")
		day, clue, _ := strings.Cut(path, "/")
		if day != "3-5-24" {
			http.NotFound(w, r)
			return
		}
		switch {
		case clue == "":
			link := func(slug, text string) string {
				return fmt.Sprintf(`<div class="tips_block"><a href="%s/nyt-mini-crossword/3-5-24/%s">%s</a></div>`, server.URL, slug, text)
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

	src := &NYTMiniCrossword{baseURL: server.URL, client: server.Client()}
	p, err := src.Fetch(context.Background(), "2024-03-05")
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(p.Grid, []string{"AB", "CD"}) {
		t.Errorf("grid %v", p.Grid)
	}
	if p.Clues[0] != (Clue{Across, 1, "First & foremost"}) {
		t.Errorf("first clue %+v", p.Clues[0])
	}
	if p.SourceURL != server.URL+"/nyt-mini-crossword/3-5-24" {
		t.Errorf("source %s", p.SourceURL)
	}
	if requests != 6 {
		t.Errorf("%d requests, want 6: the day, four clues and one retry", requests)
	}

	if _, err := src.Fetch(context.Background(), "2024-03-06"); err == nil || !strings.Contains(err.Error(), "404") {
		t.Errorf("missing day: got %v", err)
	}
}

func TestSameSiteRefusesOtherSites(t *testing.T) {
	if _, err := sameSite("https://nytminicrossword.com/nyt-mini-crossword/3-5-24", "https://example.com/x"); err == nil {
		t.Error("want an error")
	}
	got, err := sameSite("https://nytminicrossword.com/nyt-mini-crossword/3-5-24", "/nyt-mini-crossword/3-5-24/clue")
	if err != nil || got != "https://nytminicrossword.com/nyt-mini-crossword/3-5-24/clue" {
		t.Errorf("got %q, %v", got, err)
	}
}
