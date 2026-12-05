package wishlist

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
)

// A picture for a thing that came without one: "dinosaur pajamas" typed on a list, or a
// link whose shop wouldn't share its details. Only product photos will do: a picture of
// some other thing is worse than none.
//
// With BRAVE_SEARCH_API_KEY set it asks Brave's image search. Without it, UPCitemdb's
// product search: free and keyless, with shops' own photos of things for sale (Target,
// Walmart, …), but only about 100 searches a day and a few a minute. Its answers are
// ranked by how well each product's name matches what was asked, and a product that
// matches too little, or is an accessory for the thing (a case for a Yoto), isn't used.

const (
	imageResults   = 6
	imageMaxQuery  = 120
	imageCacheTTL  = 6 * time.Hour
	imageCacheSize = 1000
	// productMinMatch is how much of the asked-for name a product's must share to be used
	productMinMatch = 0.5
)

// productSearchGap spaces UPCitemdb searches, which turns away quicker ones (tests shorten it)
var productSearchGap = 15 * time.Second

// errSearchBusy is a search turned away for coming too soon, by the search or by us
var errSearchBusy = errors.New("image search: too soon, try later")

type imageSearcher struct {
	client *http.Client
	// braveKey picks Brave over UPCitemdb
	braveKey string
	// Where each search goes; tests point them at their own server
	braveURL, productURL string

	mu    sync.Mutex
	cache map[string]cachedImages
	// nextProduct is when UPCitemdb may be asked again
	nextProduct time.Time
}

type cachedImages struct {
	images []string
	at     time.Time
}

func newImageSearcher(client *http.Client) *imageSearcher {
	return &imageSearcher{
		client:     client,
		braveKey:   strings.TrimSpace(os.Getenv("BRAVE_SEARCH_API_KEY")),
		braveURL:   "https://api.search.brave.com/res/v1/images/search",
		productURL: "https://api.upcitemdb.com/prod/trial/search",
		cache:      map[string]cachedImages{},
	}
}

// cleanQuery is a thing's name as a search: one line, spaces squeezed, not too long
func cleanQuery(q string) string {
	q = strings.Join(strings.Fields(q), " ")
	if utf8.RuneCountInString(q) > imageMaxQuery {
		q = strings.TrimSpace(string([]rune(q)[:imageMaxQuery]))
	}
	return q
}

// Search finds a few pictures of q, best first, for someone waiting on them. None found,
// or a search that's busy or down, is an empty list, not an error: the thing goes without
// a picture, and the backfill finds it one later.
func (s *imageSearcher) Search(ctx context.Context, q string) ([]string, error) {
	q = cleanQuery(q)
	if q == "" {
		return nil, invalid("Say what to look for")
	}
	key := strings.ToLower(q)
	s.mu.Lock()
	if hit, ok := s.cache[key]; ok && time.Since(hit.at) < imageCacheTTL {
		s.mu.Unlock()
		return hit.images, nil
	}
	s.mu.Unlock()

	images, err := s.search(ctx, q, false)
	if err != nil {
		if !errors.Is(err, errSearchBusy) {
			log.Printf("wishlist image search: %v", err)
		}
		return []string{}, nil
	}
	s.remember(key, images)
	return images, nil
}

func (s *imageSearcher) remember(key string, images []string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.cache) >= imageCacheSize {
		s.cache = map[string]cachedImages{}
	}
	s.cache[key] = cachedImages{images, time.Now()}
}

// search asks whichever search is set up. wait says whether to wait for UPCitemdb's
// turn (the backfill can) or give up straight away (someone's waiting)
func (s *imageSearcher) search(ctx context.Context, q string, wait bool) ([]string, error) {
	if s.braveKey != "" {
		images, err := s.brave(ctx, q)
		// A long product name ("rei co op flash 22 pack") can find nothing where its last
		// few words ("flash 22 pack") find it
		if words := strings.Fields(q); err == nil && len(images) == 0 && len(words) > 3 {
			images, err = s.brave(ctx, strings.Join(words[len(words)-3:], " "))
		}
		return images, err
	}
	if err := s.productTurn(ctx, wait); err != nil {
		return nil, err
	}
	return s.products(ctx, q)
}

// productTurn takes the next UPCitemdb slot: now, after waiting for it, or not at all
func (s *imageSearcher) productTurn(ctx context.Context, wait bool) error {
	s.mu.Lock()
	now := time.Now()
	at := s.nextProduct
	if at.After(now) && !wait {
		s.mu.Unlock()
		return errSearchBusy
	}
	if at.Before(now) {
		at = now
	}
	s.nextProduct = at.Add(productSearchGap)
	s.mu.Unlock()
	select {
	case <-time.After(time.Until(at)):
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (s *imageSearcher) get(ctx context.Context, endpoint string, query url.Values, header http.Header, into any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint+"?"+query.Encode(), nil)
	if err != nil {
		return err
	}
	for k, v := range header {
		req.Header[k] = v
	}
	req.Header.Set("Accept", "application/json")
	res, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusTooManyRequests {
		return errSearchBusy
	}
	// UPCitemdb says it found nothing with a 404 and its NOT_FOUND code: that's an
	// answer, not the search being down, so its body is read like any other. Otherwise
	// the backfill would let go of the thing and stop, and pick it first again next tick.
	notFound := res.StatusCode == http.StatusNotFound && endpoint == s.productURL
	if res.StatusCode != http.StatusOK && !notFound {
		return fmt.Errorf("%s: status %d", req.URL.Host, res.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(into)
}

func (s *imageSearcher) brave(ctx context.Context, q string) ([]string, error) {
	var body struct {
		Results []struct {
			Thumbnail struct {
				Src string `json:"src"`
			} `json:"thumbnail"`
			Properties struct {
				URL string `json:"url"`
			} `json:"properties"`
		} `json:"results"`
	}
	err := s.get(ctx, s.braveURL,
		url.Values{"q": {q}, "count": {fmt.Sprint(imageResults * 2)}, "safesearch": {"strict"}},
		http.Header{"X-Subscription-Token": {s.braveKey}}, &body)
	if err != nil {
		return nil, err
	}
	var images []string
	for _, r := range body.Results {
		// Brave's own copy of the picture: it always loads, unlike shops' that refuse
		// being shown elsewhere
		images = appendImage(images, firstOf(r.Thumbnail.Src, r.Properties.URL))
	}
	return images, nil
}

// products asks UPCitemdb for things for sale named like q, and gives the shops' photos of
// the ones whose names match it best
func (s *imageSearcher) products(ctx context.Context, q string) ([]string, error) {
	var body struct {
		Code  string `json:"code"`
		Items []struct {
			Title  string   `json:"title"`
			Images []string `json:"images"`
		} `json:"items"`
	}
	err := s.get(ctx, s.productURL, url.Values{"s": {q}, "match_mode": {"1"}, "type": {"product"}}, nil, &body)
	if err != nil {
		return nil, err
	}
	switch body.Code {
	case "OK", "":
	case "NOT_FOUND":
		return nil, nil
	case "TOO_FAST", "EXCEED_LIMIT":
		return nil, errSearchBusy
	default:
		return nil, fmt.Errorf("upcitemdb: %s", body.Code)
	}

	type ranked struct {
		score  float64
		images []string
	}
	var matches []ranked
	for i, item := range body.Items {
		score := productMatch(q, item.Title)
		if score < productMinMatch {
			continue
		}
		// Ties keep the search's own order
		matches = append(matches, ranked{score - float64(i)*1e-6, item.Images})
	}
	sort.SliceStable(matches, func(a, b int) bool { return matches[a].score > matches[b].score })
	var images []string
	for _, m := range matches {
		for _, img := range m.images {
			images = appendImage(images, img)
		}
	}
	return images, nil
}

var wordRE = regexp.MustCompile(`[\p{L}\p{N}]+`)

// fillerWords don't say what a thing is
var fillerWords = map[string]bool{"a": true, "an": true, "the": true, "and": true, "of": true, "for": true,
	"with": true, "in": true, "to": true, "by": true, "set": true, "pack": true, "new": true}

// accessoryWords mark a product that goes with the thing rather than being it
var accessoryWords = []string{"case", "cover", "compatible", "replacement", "skin", "protector",
	"charger", "cable", "adapter", "sticker", "decal", "strap", "stand", "holder", "refill", "parts"}

func words(s string) []string {
	var out []string
	for _, w := range wordRE.FindAllString(strings.ToLower(s), -1) {
		if !fillerWords[w] {
			out = append(out, w)
		}
	}
	return out
}

// productMatch is how well a product's title matches what was asked: the share of the
// asked-for words it has. Nothing for an accessory nobody asked for, or for one without the
// asked-for name's last word, which is mostly what the thing is ("cozy socks" are socks).
func productMatch(q, title string) float64 {
	asked := words(q)
	have := words(title)
	if len(asked) == 0 {
		return 0
	}
	for _, w := range accessoryWords {
		if slices.Contains(have, w) && !slices.Contains(asked, w) {
			return 0
		}
	}
	has := func(w string) bool {
		return slices.Contains(have, w) || slices.Contains(have, strings.TrimSuffix(w, "s")) || slices.Contains(have, w+"s")
	}
	if !has(asked[len(asked)-1]) {
		return 0
	}
	found := 0
	for _, w := range asked {
		if has(w) {
			found++
		}
	}
	return float64(found) / float64(len(asked))
}

// appendImage keeps https pictures, up to imageResults, each once
func appendImage(images []string, img string) []string {
	if len(images) >= imageResults || len(img) > maxURL {
		return images
	}
	u, err := url.Parse(img)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return images
	}
	for _, have := range images {
		if have == img {
			return images
		}
	}
	return append(images, img)
}

// images answers GET /wishlist/images?q=…
func (h handlers) images(c *gin.Context) {
	images, err := h.imageSearch.Search(c.Request.Context(), c.Query("q"))
	if err != nil {
		fail(c, "images", err)
		return
	}
	if images == nil {
		images = []string{}
	}
	c.JSON(http.StatusOK, gin.H{"images": images})
}
