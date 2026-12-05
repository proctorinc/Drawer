package wishlist

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
)

// A picture for a thing that came without one: "dinosaur pajamas" typed on a list, or a
// link whose shop wouldn't share its details. The search finds a handful, so the person can
// tap through to one that fits.
//
// With BRAVE_SEARCH_API_KEY set it asks Brave's image search, which finds the products
// themselves. Without it, Openverse: free and keyless, but its pictures are people's
// photos (Flickr, Wikimedia) rather than shop shots.

const (
	imageResults   = 6
	imageMaxQuery  = 120
	imageCacheTTL  = 6 * time.Hour
	imageCacheSize = 1000
)

type imageSearcher struct {
	client *http.Client
	// braveKey picks Brave over Openverse
	braveKey string
	// Where each search goes; tests point them at their own server
	braveURL, openverseURL string

	mu    sync.Mutex
	cache map[string]cachedImages
}

type cachedImages struct {
	images []string
	at     time.Time
}

func newImageSearcher(client *http.Client) *imageSearcher {
	return &imageSearcher{
		client:       client,
		braveKey:     strings.TrimSpace(os.Getenv("BRAVE_SEARCH_API_KEY")),
		braveURL:     "https://api.search.brave.com/res/v1/images/search",
		openverseURL: "https://api.openverse.org/v1/images/",
		cache:        map[string]cachedImages{},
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

// Search finds a few pictures of q, best first. None found is an empty list, not an error.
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

	images, err := s.search(ctx, q)
	// A long product name ("rei co op flash 22 pack") can find nothing where its last
	// few words ("flash 22 pack") find it
	if words := strings.Fields(q); err == nil && len(images) == 0 && len(words) > 3 {
		images, err = s.search(ctx, strings.Join(words[len(words)-3:], " "))
	}
	if err != nil {
		// No picture is fine: the thing just goes without one
		log.Printf("wishlist image search: %v", err)
		return []string{}, nil
	}

	s.mu.Lock()
	if len(s.cache) >= imageCacheSize {
		s.cache = map[string]cachedImages{}
	}
	s.cache[key] = cachedImages{images, time.Now()}
	s.mu.Unlock()
	return images, nil
}

func (s *imageSearcher) search(ctx context.Context, q string) ([]string, error) {
	if s.braveKey != "" {
		return s.brave(ctx, q)
	}
	return s.openverse(ctx, q)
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
	if res.StatusCode != http.StatusOK {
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

func (s *imageSearcher) openverse(ctx context.Context, q string) ([]string, error) {
	var body struct {
		Results []struct {
			URL       string `json:"url"`
			Thumbnail string `json:"thumbnail"`
		} `json:"results"`
	}
	err := s.get(ctx, s.openverseURL,
		url.Values{"q": {q}, "page_size": {fmt.Sprint(imageResults)}, "mature": {"false"}},
		nil, &body)
	if err != nil {
		return nil, err
	}
	var images []string
	for _, r := range body.Results {
		// The thumbnail is Openverse's small copy: quicker than the full photo
		images = appendImage(images, firstOf(r.Thumbnail, r.URL))
	}
	return images, nil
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
