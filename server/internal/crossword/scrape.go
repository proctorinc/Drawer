package crossword

import (
	"context"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"
)

// Source fetches the puzzle for a play day.
type Source interface {
	Fetch(ctx context.Context, day string) (Puzzle, error)
}

// Fallback is a Source that can also fetch a stand-in for a play day the source has
// nothing for: the puzzle from whole years of weeks earlier, so it's the same weekday (a
// Saturday's big one for a Saturday).
type Fallback interface {
	FetchYearsBack(ctx context.Context, day string, years int) (Puzzle, error)
}

// sourceLagDays is how long after the source publishes a puzzle it's played here: four
// weeks. A whole number of weeks keeps every puzzle on the weekday it was published, so
// the source's big Saturday puzzle is played on a Saturday. And as a count of days, not a
// calendar month, it never skips or repeats a puzzle around short months or leap years.
const sourceLagDays = 28

// weeksInAYear is how far back a stand-in comes from per year: 52 weeks, the same weekday.
const weeksInAYear = 52

// Scraper reads puzzles from an answer site set by CROSSWORD_SOURCE_URL: a page per date
// (the base URL, a slash, then M-D-YY) lists the clues in grid order, each linking to a
// page with its answer. A puzzle takes one request for the day and one per clue, made one
// at a time with a pause between, so one shouldn't be shared between goroutines.
type Scraper struct {
	baseURL string
	client  *http.Client
	pause   time.Duration
	last    time.Time
}

// NewScraper reads from the site at baseURL (see Scraper).
func NewScraper(baseURL string) *Scraper {
	return &Scraper{
		baseURL: strings.TrimRight(baseURL, "/"),
		client:  &http.Client{Timeout: 20 * time.Second},
		pause:   400 * time.Millisecond,
	}
}

// The site turns away clients that don't look like a browser.
const userAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

func (s *Scraper) Fetch(ctx context.Context, day string) (Puzzle, error) {
	return s.FetchYearsBack(ctx, day, 0)
}

// FetchYearsBack is the puzzle the source published sourceLagDays before day, and then
// years × 52 weeks earlier still: a stand-in from the same weekday when day's own is missing.
func (s *Scraper) FetchYearsBack(ctx context.Context, day string, years int) (Puzzle, error) {
	t, err := time.Parse(dateLayout, day)
	if err != nil {
		return Puzzle{}, err
	}
	published := t.AddDate(0, 0, -sourceLagDays-years*weeksInAYear*7)
	dayURL := s.baseURL + "/" + published.Format("1-2-06")
	page, err := s.get(ctx, dayURL)
	if err != nil {
		return Puzzle{}, err
	}
	acrossLinks, downLinks, err := parseDayPage(page)
	if err != nil {
		return Puzzle{}, fmt.Errorf("%s: %w", dayURL, err)
	}
	across, err := s.answer(ctx, dayURL, acrossLinks)
	if err != nil {
		return Puzzle{}, err
	}
	down, err := s.answer(ctx, dayURL, downLinks)
	if err != nil {
		return Puzzle{}, err
	}

	p, err := Rebuild(day, across, down)
	if err != nil {
		return Puzzle{}, fmt.Errorf("%s: %w", dayURL, err)
	}
	p.SourceURL = dayURL
	return p, nil
}

// answer fetches each clue's page for its answers.
func (s *Scraper) answer(ctx context.Context, dayURL string, links []clueLink) ([]ListedClue, error) {
	var clues []ListedClue
	for _, link := range links {
		clueURL, err := sameSite(dayURL, link.href)
		if err != nil {
			return nil, err
		}
		page, err := s.get(ctx, clueURL)
		if err != nil {
			return nil, err
		}
		answers := parseCluePage(page)
		if len(answers) == 0 {
			return nil, fmt.Errorf("no answer on %s", clueURL)
		}
		clues = append(clues, ListedClue{Text: link.text, Answers: answers})
	}
	return clues, nil
}

// sameSite resolves a link on a page, refusing one that leaves the page's site.
func sameSite(pageURL, href string) (string, error) {
	page, err := url.Parse(pageURL)
	if err != nil {
		return "", err
	}
	link, err := page.Parse(href)
	if err != nil {
		return "", err
	}
	if link.Host != page.Host {
		return "", fmt.Errorf("clue link %s leaves %s", href, page.Host)
	}
	return link.String(), nil
}

var errServer = errors.New("server error")

// get fetches a page, trying once more if the server fails.
func (s *Scraper) get(ctx context.Context, pageURL string) (string, error) {
	page, err := s.getOnce(ctx, pageURL)
	if errors.Is(err, errServer) {
		page, err = s.getOnce(ctx, pageURL)
	}
	return page, err
}

func (s *Scraper) getOnce(ctx context.Context, pageURL string) (string, error) {
	select {
	case <-time.After(time.Until(s.last.Add(s.pause))):
	case <-ctx.Done():
		return "", ctx.Err()
	}
	defer func() { s.last = time.Now() }()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, pageURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", userAgent)
	resp, err := s.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 500 {
		return "", fmt.Errorf("%s: %w: %s", pageURL, errServer, resp.Status)
	}
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("%s: %s", pageURL, resp.Status)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	return string(body), err
}

type clueLink struct{ text, href string }

var clueLinkPattern = regexp.MustCompile(`<div class="tips_block"><a href="([^"]+)">(.*?)</a></div>`)

// parseDayPage finds the Across and Down clues, in grid order, with links to their answers.
func parseDayPage(page string) (across, down []clueLink, err error) {
	acrossAt := strings.Index(page, `<div class="across">`)
	downAt := strings.Index(page, `<div class="down">`)
	if acrossAt < 0 || downAt < acrossAt {
		return nil, nil, errors.New("no Across and Down clue lists")
	}
	across = clueLinks(page[acrossAt:downAt])
	down = clueLinks(page[downAt:])
	if len(across) == 0 || len(down) == 0 {
		return nil, nil, fmt.Errorf("%d Across and %d Down clues", len(across), len(down))
	}
	return across, down, nil
}

func clueLinks(section string) []clueLink {
	var links []clueLink
	for _, m := range clueLinkPattern.FindAllStringSubmatch(section, -1) {
		links = append(links, clueLink{text: pageText(m[2]), href: html.UnescapeString(m[1])})
	}
	return links
}

var (
	tagPattern            = regexp.MustCompile(`<[^>]*>`)
	answerListPattern     = regexp.MustCompile(`(?s)<ul class="words_block">(.*?)</ul>`)
	answerItemPattern     = regexp.MustCompile(`(?s)<li>(.*?)</li>`)
	answerSentencePattern = regexp.MustCompile(`The correct answer to the crossword clue .*?(?:&#8221;|") is ([^.<"]+)\.`)
)

func pageText(markup string) string {
	return strings.TrimSpace(html.UnescapeString(tagPattern.ReplaceAllString(markup, "")))
}

// parseCluePage finds a clue's answers: the listed ones, or failing that the one its FAQ
// gives. Answers are just their letters, in capitals.
func parseCluePage(page string) []string {
	var raw []string
	if list := answerListPattern.FindStringSubmatch(page); list != nil {
		for _, item := range answerItemPattern.FindAllStringSubmatch(list[1], -1) {
			raw = append(raw, item[1])
		}
	}
	if len(raw) == 0 {
		if m := answerSentencePattern.FindStringSubmatch(page); m != nil {
			raw = append(raw, m[1])
		}
	}

	var answers []string
	for _, r := range raw {
		answer := strings.Map(func(ch rune) rune {
			if ch >= 'A' && ch <= 'Z' {
				return ch
			}
			return -1
		}, strings.ToUpper(pageText(r)))
		if answer != "" && !slices.Contains(answers, answer) {
			answers = append(answers, answer)
		}
	}
	return answers
}
