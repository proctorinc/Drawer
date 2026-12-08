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
	"slices"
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
			// Amazon's short links (a.co/d/…, amzn.to/…) go to its product page, which
			// answers a request that came by way of them with its robot check (a 503) when
			// it shows the same page to a fresh request for it: stop here, and Preview
			// fetches the product's own link
			if seen, ok := req.Context().Value(amazonLandingKey{}).(*url.URL); ok && isAmazon(req.URL) && asinPath.MatchString(req.URL.Path) {
				*seen = *req.URL
				if !isAmazon(via[0].URL) {
					return http.ErrUseLastResponse
				}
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
	// A short link stopped at the Amazon product it leads to: that product's page, as if
	// its own link had been pasted
	if landing.Host != "" && !isAmazon(u) {
		preview, err = p.fetch(ctx, tidyURL(landing))
	}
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
	// A page with no picture and no price is the shop's front door talking ("Patagonia
	// Outdoor Clothing & Gear") or a bot check: the link's own words say more
	if preview.Name == "" || (preview.Image == "" && preview.Price == "") {
		if name := nameFromLink(u); name != "" {
			preview.Name = name
		}
	}
	// Amazon shows previewers its robot check, not the product. A short link (a.co/d/…)
	// that led to one keeps the name in the address it led to, if that had one
	// (amazon.com/Sony-WH-1000XM5-Headphones/dp/…), and Amazon's own picture of it.
	if preview.Name == "" && landing.Host != "" {
		preview.Name = amazonSlugName(landing)
	}
	if preview.Image == "" {
		preview.Image = p.amazonImage(ctx, preview.URL)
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
	// A page that only has its default color's picture (Hoka's): the linked color's, if
	// the shop has one at the address it'd be at
	if colored := linkedColorImage(preview.Image, u); colored != "" && p.isImage(ctx, colored) {
		preview.Image = colored
	}
	preview.URL = linkFor(u, res.Request.URL)
	return preview, nil
}

// linkedColorImage is a picture's address with the color code a link names put in place of
// the one it has, for shops on Salesforce Commerce that name their pictures for the style
// and color: ?dwvar_1127952_color=BBLC on a page showing …/1127952-ABSO_1.png →
// …/1127952-BBLC_1.png. "" if the link names no color or the picture isn't named so.
func linkedColorImage(img string, link *url.URL) string {
	if img == "" {
		return ""
	}
	for k, vs := range link.Query() {
		id, ok := strings.CutPrefix(strings.ToLower(k), "dwvar_")
		if id, ok = strings.CutSuffix(id, "_color"); !ok || id == "" || len(vs) == 0 {
			continue
		}
		code := strings.ToUpper(strings.TrimSpace(vs[0]))
		if !colorCode.MatchString(code) {
			continue
		}
		named := regexp.MustCompile(`(?i)/` + regexp.QuoteMeta(id) + `-([A-Z0-9]{2,6})_`)
		m := named.FindStringSubmatchIndex(img)
		if m == nil || strings.EqualFold(img[m[2]:m[3]], code) {
			return ""
		}
		return img[:m[2]] + code + img[m[3]:]
	}
	return ""
}

var colorCode = regexp.MustCompile(`^[A-Z0-9]{2,6}$`)

// isImage is a picture that's there: a shop's guessed-at address that answers with one
func (p *previewer) isImage(ctx context.Context, img string) bool {
	req, err := http.NewRequestWithContext(ctx, http.MethodHead, img, nil)
	if err != nil {
		return false
	}
	res, err := p.client.Do(req)
	if err != nil {
		return false
	}
	res.Body.Close()
	return res.StatusCode == http.StatusOK && strings.HasPrefix(res.Header.Get("Content-Type"), "image/")
}

// asinPath finds an Amazon product's ID in the ways its links put it
var asinPath = regexp.MustCompile(`/(?:dp|gp/product|gp/aw/d|exec/obidos/ASIN|d)/([A-Z0-9]{10})(?:[/?]|$)`)

func isAmazon(u *url.URL) bool {
	host := strings.TrimPrefix(u.Hostname(), "www.")
	return strings.HasPrefix(host, "amazon.") || strings.HasPrefix(host, "smile.amazon.")
}

// amazonImageHost serves Amazon's pictures of a product by its ASIN, apart from its
// pages: a test points it at its own server
var amazonImageHost = "https://m.media-amazon.com"

// amazonImage is Amazon's main picture of the product an Amazon link is to, or "". Its
// image server answers an ASIN it has no picture for with a 1×1 GIF, so that isn't one.
func (p *previewer) amazonImage(ctx context.Context, link string) string {
	u, err := url.Parse(link)
	if err != nil || !isAmazon(u) {
		return ""
	}
	m := asinPath.FindStringSubmatch(u.Path)
	if m == nil {
		return ""
	}
	img := amazonImageHost + "/images/P/" + m[1] + ".01.LZZZZZZZ.jpg"
	req, err := http.NewRequestWithContext(ctx, http.MethodHead, img, nil)
	if err != nil {
		return ""
	}
	res, err := p.client.Do(req)
	if err != nil {
		return ""
	}
	res.Body.Close()
	if res.StatusCode != http.StatusOK || res.Header.Get("Content-Type") != "image/jpeg" {
		return ""
	}
	return img
}

// amazonSlugName is the name in an Amazon product link's words before its /dp/<ASIN>
// (amazon.com/Sony-WH-1000XM5-Headphones/dp/B09XS7JWHH/ref=… → "sony wh 1000xm5
// headphones"), not its tracking after it. "" for a link without any.
func amazonSlugName(u *url.URL) string {
	loc := asinPath.FindStringIndex(u.Path)
	if loc == nil {
		return ""
	}
	return nameFromLink(&url.URL{Path: u.Path[:loc[0]]})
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
	// linkWords is a segment that reads as a name: a word, a space, then another word or
	// a number (Hoka's "clifton-9")
	linkWords = regexp.MustCompile(`(?i)[a-z]{3,}.*\s.*([a-z]{2,}|\d)`)
	// linkTrailingID is a product id on the end of the words: Sephora's "… p420652"
	linkTrailingID = regexp.MustCompile(`(?i)\s+[a-z]{0,3}\d{5,}$`)
	// linkColor is a color's name in a link's ?color=, not a code like Hoka's "BBLC"
	linkColor = regexp.MustCompile(`(?i)^[a-z][a-z ]{1,28}[a-z]$`)
	vowel     = regexp.MustCompile(`(?i)[aeiouy]`)
)

// departmentWords name a shop's departments, not a thing: a segment of nothing else
// ("mens-road") isn't the thing's name
var departmentWords = map[string]bool{
	"men": true, "mens": true, "women": true, "womens": true, "kid": true, "kids": true,
	"boys": true, "girls": true, "baby": true, "unisex": true, "road": true, "trail": true,
	"running": true, "shoes": true, "shoe": true, "clothing": true, "apparel": true,
	"accessories": true, "sale": true, "new": true, "arrivals": true, "shop": true,
	"all": true, "collections": true, "products": true, "product": true, "category": true,
	"en": true, "us": true, "and": true, "the": true, "outdoor": true, "gear": true,
	"footwear": true, "sneakers": true, "hiking": true, "walking": true, "lifestyle": true,
}

// retailers sell other makers' things, so their name isn't the thing's brand
// (nameFromLink's brand from a shop's own site: hoka.com/…/clifton-9 → "hoka clifton 9")
var retailers = map[string]bool{
	"amazon": true, "amzn": true, "target": true, "walmart": true, "costco": true,
	"bestbuy": true, "homedepot": true, "lowes": true, "rei": true, "dickssportinggoods": true,
	"nordstrom": true, "nordstromrack": true, "zappos": true, "macys": true, "kohls": true,
	"sephora": true, "ulta": true, "etsy": true, "ebay": true, "wayfair": true,
	"crateandbarrel": true, "potterybarn": true, "westelm": true, "gamestop": true,
	"newegg": true, "runningwarehouse": true, "fleetfeet": true, "backcountry": true,
	"moosejaw": true, "footlocker": true, "finishline": true, "dsw": true,
	"famousfootwear": true, "academy": true, "scheels": true, "jcpenney": true,
	"bloomingdales": true, "saksfifthavenue": true, "neimanmarcus": true,
	"urbanoutfitters": true, "anthropologie": true, "johnlewis": true, "selfridges": true,
	"ssense": true, "farfetch": true, "shopbop": true, "revolve": true, "asos": true,
	"zalando": true, "chewy": true, "michaels": true, "joann": true, "barnesandnoble": true,
	"bookshop": true, "kickstarter": true, "aliexpress": true, "temu": true, "shein": true,
	"overstock": true, "qvc": true, "hsn": true, "sierra": true, "tjmaxx": true,
	"marshalls": true, "dillards": true, "belk": true, "academysports": true,
	"runrepeat": true, "holabirdsports": true, "roadrunnersports": true, "jdsports": true,
	"champssports": true, "shoecarnival": true, "rackroomshoes": true, "6pm": true,
	"myshopify": true, "google": true,
}

// nameFromLink is the name a shop's link spells out, for when its page won't say:
// rei.com/product/220359/rei-co-op-flash-22-pack → "rei co op flash 22 pack". Ids and
// codes aren't words, so a link without any (amazon.com/dp/B0…) gives "". The thing is
// the last part with words: those before it are the shop's departments
// (dyson.com/vacuum-cleaners/cordless/v15/detect-yellow). A short name on a maker's own
// site gets the maker's name (hoka.com/en/us/mens-road/clifton-9 → "hoka clifton 9"),
// and a color the link names goes on the end, for the picture search to find that one.
// AddThings.tsx's nameFromLink reads links the same way.
func nameFromLink(u *url.URL) string {
	best := ""
	for seg := range strings.SplitSeq(u.Path, "/") {
		if s, err := url.PathUnescape(seg); err == nil {
			seg = s
		}
		seg = linkPageSuffix.ReplaceAllString(seg, "")
		seg = strings.TrimSpace(linkSeparators.ReplaceAllString(seg, " "))
		if linkWords.MatchString(seg) && !onlyDepartments(seg) {
			best = seg
		}
	}
	best = linkTrailingID.ReplaceAllString(best, "")
	words := strings.Fields(strings.ToLower(best))
	if len(words) == 0 {
		return ""
	}
	// Zappos's "hoka-clifton-9-black-black"
	words = slicesCompact(words)

	if brand := hostBrand(u.Hostname()); brand != "" && len(words) <= 3 && !slices.Contains(words, brand) {
		words = append([]string{brand}, words...)
	}
	for _, c := range linkColors(u) {
		if !strings.Contains(" "+strings.Join(words, " ")+" ", " "+c+" ") {
			words = append(words, strings.Fields(c)...)
		}
	}

	name := strings.Join(words, " ")
	if utf8.RuneCountInString(name) > 120 {
		name = strings.TrimSpace(string([]rune(name)[:120]))
	}
	return name
}

func onlyDepartments(seg string) bool {
	for w := range strings.FieldsSeq(strings.ToLower(seg)) {
		if !departmentWords[w] {
			return false
		}
	}
	return true
}

// slicesCompact drops a word repeated right after itself
func slicesCompact(words []string) []string {
	out := words[:1]
	for _, w := range words[1:] {
		if w != out[len(out)-1] {
			out = append(out, w)
		}
	}
	return out
}

// hostBrand is the maker a shop's own site is named for (www.hoka.com → "hoka"), or ""
// for a shop that sells others' things, or a name that isn't a word
func hostBrand(host string) string {
	labels := strings.Split(strings.ToLower(host), ".")
	if len(labels) < 2 {
		return ""
	}
	brand := labels[len(labels)-2]
	// shop.example.co.uk
	if len(labels) >= 3 && (brand == "co" || brand == "com") && len(labels[len(labels)-1]) == 2 {
		brand = labels[len(labels)-3]
	}
	if len(brand) < 3 || retailers[brand] {
		return ""
	}
	for _, r := range brand {
		if r < 'a' || r > 'z' {
			return ""
		}
	}
	return brand
}

// linkColors are the colors a link names by name (?color=black), lowercased
func linkColors(u *url.URL) []string {
	var colors []string
	for k, vs := range u.Query() {
		k = strings.ToLower(k)
		if k != "color" && k != "colour" && !(strings.HasPrefix(k, "dwvar_") && strings.HasSuffix(k, "_color")) {
			continue
		}
		for _, v := range vs {
			v = strings.ToLower(cleanText(linkSeparators.ReplaceAllString(v, " ")))
			if linkColor.MatchString(v) && vowel.MatchString(v) {
				colors = append(colors, v)
			}
		}
	}
	return colors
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
	// A shop's bot check ("Human or robot?") says nothing about the thing
	if isBlockPage(pg) {
		return preview
	}

	product := findProduct(pg.jsonLD, at)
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
	preview.Name = trimSiteName(cleanText(unescapeText(preview.Name)), site)
	// A page that only names its shop (a store's home page, an app that draws itself
	// later) hasn't said what the thing is
	if (site != "" && strings.EqualFold(preview.Name, site)) ||
		// or only its address: Amazon's robot check is "Amazon.com"
		strings.EqualFold(preview.Name, strings.TrimPrefix(at.Hostname(), "www.")) {
		preview.Name = ""
	}
	preview.Name = shortName(preview.Name)
	if utf8.RuneCountInString(preview.Name) > maxName {
		preview.Name = string([]rune(preview.Name)[:maxName-1]) + "…"
	}

	// A shop that lists its picture in sizes, smallest first (Hoka's), shares a big one
	ogImage := meta("og:image:secure_url", "og:image", "og:image:url")
	if ogImage != "" && slices.ContainsFunc(product.images, func(img string) bool { return sameFile(img, ogImage) }) {
		product.image = ogImage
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

// blockTitles are the titles of the pages shops' bot checks put in front of their own,
// often with a 200: Akamai's "Access Denied", PerimeterX's "Human or robot?",
// Cloudflare's "Just a moment...", Imperva's "Pardon Our Interruption"
var blockTitles = []string{
	"human or robot", "are you a robot", "are you a human", "verify you are human",
	"verifying you are human", "access denied", "access to this page has been denied",
	"just a moment", "attention required", "pardon our interruption", "site unavailable",
	"request blocked", "robot check", "security check", "bot detection", "captcha",
	"please enable js", "please enable javascript", "one more step",
}

// isBlockPage is a bot check standing where a shop's page should be. Its title gives it
// away; a real product page has its name in its tags or JSON-LD, whatever its title says.
func isBlockPage(pg page) bool {
	if pg.meta["og:title"] != "" || len(pg.jsonLD) > 0 || pg.amzTitle != "" {
		return false
	}
	title := strings.ToLower(cleanText(pg.title))
	for _, b := range blockTitles {
		if strings.Contains(title, b) {
			return true
		}
	}
	return false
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
// unescapeText decodes the HTML entities a shop left in a name, even escaped twice over:
// Zappos's JSON-LD has "Clifton 9 GTX&amp;#174;" for "Clifton 9 GTX®"
func unescapeText(s string) string {
	for range 3 {
		decoded := html.UnescapeString(s)
		if decoded == s {
			break
		}
		s = decoded
	}
	return s
}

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
type product struct {
	name, image, price, currency string
	// images are all the pictures it lists
	images []string
}

// findProduct reads the first Product (or ProductGroup) in a page's JSON-LD, as the
// variant the link at picked if it picked one: the color in a shoe's link
func findProduct(scripts []string, at *url.URL) product {
	keys := variantKeys(at)
	for _, script := range scripts {
		var data any
		if json.Unmarshal([]byte(strings.TrimSpace(script)), &data) != nil {
			continue
		}
		if p, ok := searchProduct(data, keys, 0); ok {
			return p
		}
	}
	return product{}
}

// searchProduct finds the first object typed Product, in a list or an @graph
func searchProduct(v any, keys map[string]bool, depth int) (product, bool) {
	if depth > 6 {
		return product{}, false
	}
	switch v := v.(type) {
	case []any:
		for _, item := range v {
			if p, ok := searchProduct(item, keys, depth+1); ok {
				return p, true
			}
		}
	case map[string]any:
		if isType(v["@type"], "Product") || isType(v["@type"], "ProductGroup") {
			return productOf(v, keys), true
		}
		if graph, ok := v["@graph"]; ok {
			return searchProduct(graph, keys, depth+1)
		}
	}
	return product{}, false
}

// productOf reads a Product. One with variants (a ProductGroup's hasVariant: each color
// and size of a shoe) takes the picture and price of the one its link names, else
// fills what it lacks from the first that has it. A list of offers (Shopify's, one per
// variant) gives the price of the one its link names.
func productOf(v map[string]any, keys map[string]bool) product {
	p := product{name: str(v["name"]), image: imageOf(v["image"]), images: imagesOf(v["image"])}
	offers := v["offers"]
	if list, ok := offers.([]any); ok && len(keys) > 0 {
		for _, o := range list {
			if o, ok := o.(map[string]any); ok && matchesLink(o, keys) {
				offers = o
				break
			}
		}
	}
	p.price, p.currency = priceOf(offers, 0)

	var variants []map[string]any
	if list, ok := v["hasVariant"].([]any); ok {
		for _, item := range list {
			if item, ok := item.(map[string]any); ok {
				variants = append(variants, item)
			}
		}
	}
	for _, vr := range variants {
		if len(keys) > 0 && matchesLink(vr, keys) {
			if img := imageOf(vr["image"]); img != "" {
				p.image = img
			}
			if price, currency := priceOf(vr["offers"], 0); price != "" {
				p.price, p.currency = price, currency
			}
			break
		}
	}
	for _, vr := range variants {
		if p.image == "" {
			p.image = imageOf(vr["image"])
		}
		if p.price == "" {
			p.price, p.currency = priceOf(vr["offers"], 0)
		}
	}
	if p.name == "" && len(variants) > 0 {
		p.name = str(variants[0]["name"])
	}
	return p
}

// variantParams are the query parameters shops name a variant with:
// ?color=black, ?variant=4012 (Shopify), ?sku=…, and Salesforce shops' (Hoka's)
// ?dwvar_1127895_color=BBLC
var variantParams = map[string]bool{
	"color": true, "colour": true, "colorcode": true, "color_code": true, "colorid": true,
	"color_id": true, "variant": true, "variantid": true, "variant_id": true, "sku": true,
	"skuid": true, "style": true,
}

// variantKeys are the values a link names its variant by, lowercased: its variant
// parameters', and the part after /color/ in its path (Zappos's /product/…/color/3)
func variantKeys(u *url.URL) map[string]bool {
	keys := map[string]bool{}
	if u == nil {
		return keys
	}
	for k, vs := range u.Query() {
		k = strings.ToLower(k)
		if variantParams[k] || (strings.HasPrefix(k, "dwvar_") && strings.HasSuffix(k, "_color")) {
			for _, v := range vs {
				if v = strings.ToLower(strings.TrimSpace(v)); v != "" {
					keys[v] = true
				}
			}
		}
	}
	segs := strings.Split(u.Path, "/")
	for i, seg := range segs[:max(len(segs)-1, 0)] {
		if seg = strings.ToLower(seg); seg == "color" || seg == "colour" || seg == "variant" {
			if v := strings.ToLower(segs[i+1]); v != "" {
				keys[v] = true
			}
		}
	}
	return keys
}

// matchesLink is a variant (or an offer) that's the one a link's keys name: by its own
// link's keys, or an id or color equal to one
func matchesLink(v map[string]any, keys map[string]bool) bool {
	for _, field := range []string{"sku", "productID", "color", "mpn", "gtin", "gtin12", "gtin13", "gtin14", "identifier"} {
		if s := strings.ToLower(strings.TrimSpace(str(v[field]))); s != "" && keys[s] {
			return true
		}
	}
	for _, field := range []string{"url", "@id"} {
		if s := str(v[field]); s != "" {
			if u, err := url.Parse(s); err == nil {
				for k := range variantKeys(u) {
					if keys[k] {
						return true
					}
				}
			}
		}
	}
	return false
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

// imagesOf is every picture a JSON-LD image lists
func imagesOf(v any) []string {
	if list, ok := v.([]any); ok {
		var images []string
		for _, item := range list {
			if img := imageOf(item); img != "" {
				images = append(images, img)
			}
		}
		return images
	}
	if img := imageOf(v); img != "" {
		return []string{img}
	}
	return nil
}

// sameFile is two pictures' addresses ending in the same file: one picture in two sizes
func sameFile(a, b string) bool {
	ua, errA := url.Parse(a)
	ub, errB := url.Parse(b)
	return errA == nil && errB == nil && path.Base(ua.Path) != "/" && path.Base(ua.Path) == path.Base(ub.Path)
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
