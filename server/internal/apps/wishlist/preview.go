package wishlist

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"net/url"
	"path"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"golang.org/x/net/html"
)

// Preview is what a product page says about itself, to fill in an item from a pasted link
// (src/wish/types.ts LinkPreview). Anything it couldn't find is "".
type Preview struct {
	// Where the link ends up, tidied: Amazon's become amazon.com/dp/<ASIN>
	URL   string `json:"url"`
	Name  string `json:"name"`
	Image string `json:"image"`
	Price string `json:"price"`
}

// Limits on fetching someone else's page
const (
	previewTimeout   = 8 * time.Second
	previewMaxBytes  = 3 << 20
	previewRedirects = 5
	previewCacheTTL  = time.Hour
	previewCacheSize = 500
)

// errBlocked is a link to somewhere a preview mustn't go: this machine, its network, or
// a port that isn't the web's
var errBlocked = errors.New("that address isn't allowed")

// previewer fetches product pages. Every connection it makes checks where it's going, so
// a link (or a redirect, or a DNS answer) can't point it at the server's own network.
type previewer struct {
	client *http.Client
	// allowPrivate lets tests preview their own local server
	allowPrivate bool

	mu    sync.Mutex
	cache map[string]cachedPreview
}

type cachedPreview struct {
	preview Preview
	at      time.Time
}

func newPreviewer(allowPrivate bool) *previewer {
	p := &previewer{allowPrivate: allowPrivate, cache: map[string]cachedPreview{}}
	dialer := &net.Dialer{Timeout: 4 * time.Second}
	transport := &http.Transport{
		Proxy: nil,
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, err
			}
			if !p.allowPrivate && port != "80" && port != "443" {
				return nil, errBlocked
			}
			ips, err := net.DefaultResolver.LookupIPAddr(ctx, host)
			if err != nil {
				return nil, err
			}
			if len(ips) == 0 {
				return nil, errBlocked
			}
			// Any private answer refuses the lot, so a name can't mix one in
			for _, ip := range ips {
				if !p.allowPrivate && privateIP(ip.IP) {
					return nil, errBlocked
				}
			}
			// Dial the address just checked, not the name, so it can't change in between
			return dialer.DialContext(ctx, network, net.JoinHostPort(ips[0].IP.String(), port))
		},
		TLSHandshakeTimeout:    4 * time.Second,
		ResponseHeaderTimeout:  6 * time.Second,
		MaxResponseHeaderBytes: 64 << 10,
	}
	p.client = &http.Client{
		Transport: transport,
		Timeout:   previewTimeout,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= previewRedirects {
				return errors.New("too many redirects")
			}
			if req.URL.Scheme != "http" && req.URL.Scheme != "https" {
				return errBlocked
			}
			// Amazon's short links (a.co/d/…) go to its product page, which often turns
			// us away: where they were headed is still the product
			if seen, ok := req.Context().Value(amazonLandingKey{}).(*url.URL); ok && isAmazon(req.URL) && asinPath.MatchString(req.URL.Path) {
				*seen = *req.URL
			}
			return nil
		},
	}
	return p
}

// cgnat is the carrier-grade NAT range, which Go's IsPrivate doesn't count
var cgnat = &net.IPNet{IP: net.IPv4(100, 64, 0, 0), Mask: net.CIDRMask(10, 32)}

// privateIP is an address on this machine or a private network, not the open internet
func privateIP(ip net.IP) bool {
	return ip.IsLoopback() || ip.IsPrivate() || ip.IsUnspecified() ||
		ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast() ||
		ip.IsInterfaceLocalMulticast() || cgnat.Contains(ip) ||
		(ip.To4() != nil && ip.To4()[0] == 0)
}

// amazonLandingKey carries a fetch's *url.URL for the Amazon product page its redirects
// headed to, if any
type amazonLandingKey struct{}

// linkInText is the first web address in a run of text: apps' share buttons send a
// sentence and a title around the link ("Check out this item on Amazon … https://a.co/d/…")
var linkInText = regexp.MustCompile(`https?://[^\s<>"'` + "`" + `]+`)

// cleanLink is a pasted link as a URL to fetch: "amazon.com/…" gets its https, a link
// shared with words around it is just the link, and anything that isn't a web address
// is refused
func cleanLink(raw string) (*url.URL, error) {
	raw = strings.TrimSpace(raw)
	if strings.ContainsAny(raw, " \t\r\n") {
		found := linkInText.FindString(raw)
		if found == "" {
			return nil, invalid("That link doesn't look right")
		}
		raw = strings.TrimRight(found, ".,;:!?)'\"")
	}
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || len(raw) > maxURL {
		return nil, invalid("That link doesn't look right")
	}
	u.Fragment = ""
	return u, nil
}

// Preview fetches the page a link points to and reads what it's selling. A page that
// can't be fetched still gives back the tidied link, so the item can keep it.
func (p *previewer) Preview(ctx context.Context, raw string) (Preview, error) {
	u, err := cleanLink(raw)
	if err != nil {
		return Preview{}, err
	}
	key := u.String()
	p.mu.Lock()
	if hit, ok := p.cache[key]; ok && time.Since(hit.at) < previewCacheTTL {
		p.mu.Unlock()
		return hit.preview, nil
	}
	p.mu.Unlock()

	landing := &url.URL{}
	preview, err := p.fetch(context.WithValue(ctx, amazonLandingKey{}, landing), u)
	if err != nil {
		// A shop that turned us away (Amazon often does) still leaves a usable link, and
		// a short link that got as far as an Amazon product keeps that product's
		log.Printf("wishlist preview %s: %v", u.Host, err)
		preview = Preview{URL: tidyURL(u).String()}
		if landing.Host != "" {
			preview.URL = linkFor(u, landing)
		}
	}
	// Costco, Best Buy, Home Depot, Lowe's and others keep their pages from previewers,
	// but name the thing in its link: that's enough for the image search to find a picture
	if preview.Name == "" {
		preview.Name = nameFromLink(u)
	}

	p.mu.Lock()
	if len(p.cache) >= previewCacheSize {
		p.cache = map[string]cachedPreview{}
	}
	p.cache[key] = cachedPreview{preview, time.Now()}
	p.mu.Unlock()
	return preview, nil
}

func (p *previewer) fetch(ctx context.Context, u *url.URL) (Preview, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return Preview{}, err
	}
	// Says what it is, like other link previewers (Slack's, iMessage's): shops that
	// share their details with previewers do, and ones that don't are left be
	req.Header.Set("User-Agent", "Mozilla/5.0 (compatible; WishlistLinkPreview/1.0; +https://wishlist.mattyp.app)")
	req.Header.Set("Accept", "text/html,application/xhtml+xml")
	req.Header.Set("Accept-Language", "en-US,en;q=0.9")
	res, err := p.client.Do(req)
	if err != nil {
		return Preview{}, err
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode > 299 {
		return Preview{}, fmt.Errorf("status %d", res.StatusCode)
	}
	if mediaType, _, _ := mime.ParseMediaType(res.Header.Get("Content-Type")); mediaType != "text/html" && mediaType != "application/xhtml+xml" {
		return Preview{}, fmt.Errorf("not a page: %q", mediaType)
	}
	page, err := io.ReadAll(io.LimitReader(res.Body, previewMaxBytes))
	if err != nil {
		return Preview{}, err
	}
	// Where the redirects ended up: relative pictures are relative to that
	preview := parsePreview(string(page), res.Request.URL)
	preview.URL = linkFor(u, res.Request.URL)
	return preview, nil
}

// asinPath finds an Amazon product's ID in the ways its links put it
var asinPath = regexp.MustCompile(`/(?:dp|gp/product|gp/aw/d|exec/obidos/ASIN|d)/([A-Z0-9]{10})(?:[/?]|$)`)

func isAmazon(u *url.URL) bool {
	host := strings.TrimPrefix(u.Hostname(), "www.")
	return strings.HasPrefix(host, "amazon.") || strings.HasPrefix(host, "smile.amazon.")
}

// linkFor is the link an item keeps: the one pasted, tidied. A shop may redirect a
// product that's gone to a category page, and that isn't what was asked for. Only a
// short link to an Amazon product (amzn.to, a.co) takes the address it led to.
func linkFor(pasted, landed *url.URL) string {
	if !isAmazon(pasted) && isAmazon(landed) && asinPath.MatchString(landed.Path) {
		return tidyURL(landed).String()
	}
	return tidyURL(pasted).String()
}

// tidyURL drops an Amazon link's tracking down to amazon.com/dp/<ASIN>; others stay as they are
func tidyURL(u *url.URL) *url.URL {
	if !isAmazon(u) {
		return u
	}
	m := asinPath.FindStringSubmatch(u.Path)
	if m == nil {
		return u
	}
	host := strings.TrimPrefix(u.Hostname(), "smile.")
	if !strings.HasPrefix(host, "www.") {
		host = "www." + host
	}
	return &url.URL{Scheme: "https", Host: host, Path: "/dp/" + m[1]}
}

var (
	// linkPageSuffix is a page's file ending, and Costco's ".product.<id>" before it
	linkPageSuffix = regexp.MustCompile(`(?i)(\.product\.\d+)?\.(html?|php|aspx?|jsp|p)$`)
	linkSeparators = regexp.MustCompile(`[-_+]+`)
	// linkWords is a segment that reads as words: a few letters, a space, a couple more
	linkWords = regexp.MustCompile(`(?i)[a-z]{3,}.*\s.*[a-z]{2,}`)
	// linkTrailingID is a product id on the end of the words: Sephora's "… p420652"
	linkTrailingID = regexp.MustCompile(`(?i)\s+[a-z]{0,3}\d{5,}$`)
)

// nameFromLink is the name a shop's link spells out, for when its page won't say:
// rei.com/product/220359/rei-co-op-flash-22-pack → "rei co op flash 22 pack". Ids and
// codes aren't words, so a link without any (amazon.com/dp/B0…) gives "". The thing is
// the last part with words: those before it are the shop's departments
// (dyson.com/vacuum-cleaners/cordless/v15/detect-yellow). AddThings.tsx's nameFromLink
// reads links the same way.
func nameFromLink(u *url.URL) string {
	best := ""
	for seg := range strings.SplitSeq(u.Path, "/") {
		if s, err := url.PathUnescape(seg); err == nil {
			seg = s
		}
		seg = linkPageSuffix.ReplaceAllString(seg, "")
		seg = strings.TrimSpace(linkSeparators.ReplaceAllString(seg, " "))
		if linkWords.MatchString(seg) {
			best = seg
		}
	}
	best = linkTrailingID.ReplaceAllString(best, "")
	best = strings.ToLower(cleanText(best))
	if utf8.RuneCountInString(best) > 120 {
		best = strings.TrimSpace(string([]rune(best)[:120]))
	}
	return best
}

// page is what the walk over a page collected
type page struct {
	meta     map[string]string
	title    string
	jsonLD   []string
	amzTitle string
	amzImage string
}

// parsePreview reads a product page: its JSON-LD Product first (most shops have one),
// then its Open Graph and Twitter tags, then Amazon's own markup, then its <title>
func parsePreview(body string, at *url.URL) Preview {
	doc, err := html.Parse(strings.NewReader(body))
	preview := Preview{URL: tidyURL(at).String()}
	if err != nil {
		return preview
	}
	pg := page{meta: map[string]string{}}
	walk(doc, &pg)

	product := findProduct(pg.jsonLD)
	meta := func(keys ...string) string {
		for _, k := range keys {
			if v := strings.TrimSpace(pg.meta[k]); v != "" {
				return v
			}
		}
		return ""
	}

	preview.Name = firstOf(product.name, pg.amzTitle, meta("og:title", "twitter:title"), pg.title)
	site := meta("og:site_name")
	preview.Name = trimSiteName(cleanText(preview.Name), site)
	// A page that only names its shop (a store's home page, an app that draws itself
	// later) hasn't said what the thing is
	if site != "" && strings.EqualFold(preview.Name, site) {
		preview.Name = ""
	}
	preview.Name = shortName(preview.Name)
	if utf8.RuneCountInString(preview.Name) > maxName {
		preview.Name = string([]rune(preview.Name)[:maxName-1]) + "…"
	}

	for _, img := range []string{product.image, meta("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"), pg.amzImage} {
		// A shop's logo, standing in when a page has no picture of its own, isn't the thing
		if abs := absolute(at, img); abs != "" && !isLogo(abs) {
			preview.Image = abs
			break
		}
	}

	if product.price != "" {
		preview.Price = formatPrice(product.price, product.currency)
	} else if amount := meta("product:price:amount", "og:price:amount", "itemprop:price"); amount != "" {
		preview.Price = formatPrice(amount, meta("product:price:currency", "og:price:currency", "itemprop:priceCurrency"))
	}
	return preview
}

func firstOf(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

func walk(n *html.Node, pg *page) {
	if n.Type == html.ElementNode {
		attr := func(key string) string {
			for _, a := range n.Attr {
				if strings.EqualFold(a.Key, key) {
					return a.Val
				}
			}
			return ""
		}
		switch n.Data {
		case "meta":
			content := attr("content")
			for _, key := range []string{attr("property"), attr("name")} {
				if key = strings.ToLower(strings.TrimSpace(key)); key != "" {
					if _, seen := pg.meta[key]; !seen {
						pg.meta[key] = content
					}
				}
			}
			if prop := attr("itemprop"); prop != "" && content != "" {
				if _, seen := pg.meta["itemprop:"+prop]; !seen {
					pg.meta["itemprop:"+prop] = content
				}
			}
		case "title":
			if pg.title == "" {
				pg.title = textOf(n)
			}
		case "script":
			if strings.Contains(strings.ToLower(attr("type")), "ld+json") {
				pg.jsonLD = append(pg.jsonLD, textOf(n))
			}
		}
		// Amazon's product page has no Open Graph tags, but these
		switch attr("id") {
		case "productTitle":
			pg.amzTitle = textOf(n)
		case "landingImage", "imgBlkFront":
			if pg.amzImage == "" {
				pg.amzImage = firstOf(attr("data-old-hires"), attr("src"))
			}
		}
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		walk(c, pg)
	}
}

func textOf(n *html.Node) string {
	var b strings.Builder
	var collect func(*html.Node)
	collect = func(n *html.Node) {
		if n.Type == html.TextNode {
			b.WriteString(n.Data)
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			collect(c)
		}
	}
	collect(n)
	return b.String()
}

// shortName cuts a run-on product name (Amazon's list every feature) at its first
// natural break past the start: "Sony WH-1000XM5 Headphones, Noise Canceling, …" → the
// part before the comma. Short names are left alone.
func shortName(name string) string {
	const long, keep = 60, 20
	if utf8.RuneCountInString(name) <= long {
		return name
	}
	cut := -1
	for _, sep := range []string{": ", " - ", " – ", " — ", " | ", ", ", " (", "; "} {
		// Past the first few characters, so a brand's own "X: " doesn't leave just "X"
		if i := strings.Index(name[min(len(name), keep):], sep); i >= 0 {
			if at := i + min(len(name), keep); cut < 0 || at < cut {
				cut = at
			}
		}
	}
	if cut < 0 {
		return name
	}
	return strings.TrimSpace(name[:cut])
}

// cleanText squeezes a name's whitespace to single spaces
func cleanText(s string) string {
	return strings.Join(strings.Fields(s), " ")
}

// trimSiteName takes a shop's name off the end (or front) of a page's title:
// "Strider 12 Sport | REI Co-op" → "Strider 12 Sport"; "Amazon.com: Kindle" → "Kindle"
func trimSiteName(name, site string) string {
	name = strings.TrimPrefix(name, "Amazon.com: ")
	name = strings.TrimSuffix(name, " : Amazon.com")
	if site == "" {
		return name
	}
	for _, sep := range []string{" | ", " - ", " – ", " — ", " : "} {
		if trimmed, ok := strings.CutSuffix(name, sep+site); ok && trimmed != "" {
			return trimmed
		}
		if trimmed, ok := strings.CutPrefix(name, site+sep); ok && trimmed != "" {
			return trimmed
		}
	}
	return name
}

// isLogo is a picture whose file is named as a logo
func isLogo(img string) bool {
	u, err := url.Parse(img)
	return err == nil && strings.Contains(strings.ToLower(path.Base(u.Path)), "logo")
}

// absolute is img as a full http(s) address, relative to the page it was on, or ""
func absolute(page *url.URL, img string) string {
	img = strings.TrimSpace(img)
	if img == "" || strings.HasPrefix(img, "data:") {
		return ""
	}
	u, err := page.Parse(img)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || len(u.String()) > maxURL {
		return ""
	}
	return u.String()
}

var currencySymbols = map[string]string{"USD": "$", "CAD": "CA$", "AUD": "A$", "EUR": "€", "GBP": "£", "JPY": "¥"}

// formatPrice is "$39.99", "$40" or "40 CHF" from an amount and its currency code
func formatPrice(amount, currency string) string {
	amount = strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(amount), "$€£¥"))
	n, err := strconv.ParseFloat(strings.ReplaceAll(amount, ",", ""), 64)
	if err != nil || n <= 0 {
		return ""
	}
	text := strconv.FormatFloat(n, 'f', 2, 64)
	text = strings.TrimSuffix(text, ".00")
	currency = strings.ToUpper(strings.TrimSpace(currency))
	if currency == "" {
		currency = "USD"
	}
	var out string
	if symbol, ok := currencySymbols[currency]; ok {
		out = symbol + text
	} else {
		out = text + " " + currency
	}
	if utf8.RuneCountInString(out) > maxPrice {
		return ""
	}
	return out
}

// product is what a page's JSON-LD says about the Product on it
type product struct{ name, image, price, currency string }

func findProduct(scripts []string) product {
	for _, script := range scripts {
		var data any
		if json.Unmarshal([]byte(strings.TrimSpace(script)), &data) != nil {
			continue
		}
		if p, ok := searchProduct(data, 0); ok {
			return p
		}
	}
	return product{}
}

// searchProduct finds the first object typed Product, in a list or an @graph
func searchProduct(v any, depth int) (product, bool) {
	if depth > 6 {
		return product{}, false
	}
	switch v := v.(type) {
	case []any:
		for _, item := range v {
			if p, ok := searchProduct(item, depth+1); ok {
				return p, true
			}
		}
	case map[string]any:
		if isType(v["@type"], "Product") || isType(v["@type"], "ProductGroup") {
			p := product{name: str(v["name"]), image: imageOf(v["image"])}
			p.price, p.currency = priceOf(v["offers"], 0)
			return p, true
		}
		if graph, ok := v["@graph"]; ok {
			return searchProduct(graph, depth+1)
		}
	}
	return product{}, false
}

func isType(v any, want string) bool {
	switch v := v.(type) {
	case string:
		return v == want
	case []any:
		for _, t := range v {
			if t == want {
				return true
			}
		}
	}
	return false
}

// str is a JSON-LD value as text: numbers count, since prices are often numbers
func str(v any) string {
	switch v := v.(type) {
	case string:
		return v
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	}
	return ""
}

// imageOf is a JSON-LD image: a URL, a list of them, or an ImageObject
func imageOf(v any) string {
	switch v := v.(type) {
	case string:
		return v
	case []any:
		for _, item := range v {
			if img := imageOf(item); img != "" {
				return img
			}
		}
	case map[string]any:
		return firstOf(str(v["url"]), str(v["contentUrl"]))
	}
	return ""
}

// priceOf is an Offer's (or AggregateOffer's, or the first of a list's) price and currency
func priceOf(v any, depth int) (string, string) {
	if depth > 3 {
		return "", ""
	}
	switch v := v.(type) {
	case []any:
		for _, item := range v {
			if price, currency := priceOf(item, depth+1); price != "" {
				return price, currency
			}
		}
	case map[string]any:
		price := firstOf(str(v["price"]), str(v["lowPrice"]))
		currency := str(v["priceCurrency"])
		if price == "" {
			if spec, ok := v["priceSpecification"]; ok {
				return priceOf(spec, depth+1)
			}
			if offers, ok := v["offers"]; ok {
				return priceOf(offers, depth+1)
			}
		}
		return price, currency
	}
	return "", ""
}

// preview answers GET /wishlist/preview?url=…
func (h handlers) preview(c *gin.Context) {
	preview, err := h.previews.Preview(c.Request.Context(), c.Query("url"))
	if err != nil {
		fail(c, "preview", err)
		return
	}
	c.JSON(http.StatusOK, preview)
}
