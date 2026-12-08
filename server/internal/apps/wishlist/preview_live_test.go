//go:build live

package wishlist

// Live checks against real shops' product pages, to see which ones a pasted link gets a
// picture from. They hit the internet and shops change their pages, so they only run when
// asked:
//
//	cd server && go test -tags live -run TestLiveShops -v ./internal/apps/wishlist/

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

var liveShops = []struct{ shop, link string }{
	{"Amazon", "https://www.amazon.com/dp/B0BDHWDR12"},
	{"Costco", "https://www.costco.com/apple-airpods-pro-2-wireless-earbuds-active-noise-cancellation-hearing-aid-feature.product.4000118614.html"},
	{"Best Buy", "https://www.bestbuy.com/product/apple-airpods-pro-2nd-generation-white/JJ8ZH6TPSW"},
	{"Best Buy (old)", "https://www.bestbuy.com/site/apple-geek-squad-certified-refurbished-airpods-pro-white/6394628.p?skuId=6394628"},
	{"Target", "https://www.target.com/p/lego-botanicals-happy-plants-toy-for-kids-9-10349/-/A-93342476"},
	{"Walmart", "https://www.walmart.com/ip/LEGO-Creator-3-in-1-Iconic-Pirate-Ship-Toy-Building-Set-for-Boys-Girls-Ages-9-With-5-Minifigures-Gift-for-Kids-Birthdays-31387/18682011353"},
	{"Home Depot", "https://www.homedepot.com/p/DEWALT-20V-MAX-Cordless-1-2-in-Drill-Driver-2-20V-1-3Ah-Batteries-Charger-and-Bag-DCD771C2/204279858"},
	{"Lowe's", "https://www.lowes.com/pd/DEWALT-20-volt-Max-Brushless-Drill-1-Battery-Included-Charger-Included-and-Soft-Bag-included/5014148635"},
	{"REI", "https://www.rei.com/product/205213/stanley-adventure-vacuum-quencher-travel-tumbler-40-fl-oz"},
	{"Dick's", "https://www.dickssportinggoods.com/p/stanley-40-ozquencher-h2-0-fluted-tumbler-25stau40zh20fltdqhyd/25stau40zh20fltdqhyd"},
	{"Nordstrom", "https://www.nordstrom.com/s/stanley-the-quencher-h2-0-flowstate-40-ounce-tumbler/7113392"},
	{"Williams Sonoma", "https://www.williams-sonoma.com/products/kitchenaid-artisan-stand-mixer/"},
	{"Crate & Barrel", "https://www.crateandbarrel.com/kitchenaid-artisan-series-5-quart-tilt-head-steel-blue-stand-mixer/s609174"},
	{"Kohl's", "https://www.kohls.com/product/prd-8757628/nintendo-switch-2-gaming-console.jsp"},
	{"Macy's", "https://www.macys.com/shop/product/nintendo-switch-2-console-black?ID=23622706"},
	{"GameStop", "https://www.gamestop.com/consoles-hardware/nintendo-switch-2/products/nintendo-switch-2/20019700.html"},
	{"Newegg", "https://www.newegg.com/black-nintendo-beeskb6aa-switch-2-console/p/N82E16878966017"},
	{"Sephora", "https://www.sephora.com/product/lip-sleeping-mask-P420652"},
	{"Ulta", "https://www.ulta.com/p/gotta-have-its-best-sellers-gift-set-pimprod2059350?sku=2657743"},
	{"Lululemon", "https://shop.lululemon.com/p/everywhere-belt-bag/p2c308toaw"},
	{"Nike", "https://www.nike.com/t/air-force-1-07-edge-mens-shoes-XVPIszaq/IM5750-100"},
	{"IKEA", "https://www.ikea.com/us/en/p/kallax-shelf-unit-white-90301555/"},
	{"Dyson", "https://www.dyson.com/vacuum-cleaners/cordless/v15/detect-yellow"},
	{"eBay", "https://www.ebay.com/itm/125587683233"},
	{"QVC", "https://www.qvc.com/qvc.product.V87336.html"},
	{"Hoka", "https://www.hoka.com/en/us/mens-road/clifton-9/1127895.html?dwvar_1127895_color=BBLC"},
	{"Hoka (Bondi)", "https://www.hoka.com/en/us/womens-road/bondi-8/1127952.html"},
	{"Allbirds", "https://www.allbirds.com/products/mens-tree-runners"},
	{"WeatherTech", "https://www.weathertech.com/seatback-cargo-liner-hp-ford-explorer.html?year=2026&wt_color=Black&wt_settype=Behind3rdRowSeating&ymmSearch=true"},
}

func TestLiveShops(t *testing.T) {
	// The package's tests shorten UPCitemdb's spacing; the real one keeps it answering
	productSearchGap = 15 * time.Second
	p := newPreviewer(false)
	type row struct {
		shop    string
		preview Preview
		image   string
		took    time.Duration
		// fallback is what the image search found from the link's name, for a shop
		// that wouldn't share its page
		fallback string
	}
	rows := make([]row, len(liveShops))
	var wg sync.WaitGroup
	for i, s := range liveShops {
		wg.Add(1)
		go func() {
			defer wg.Done()
			start := time.Now()
			ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
			defer cancel()
			preview, err := p.Preview(ctx, s.link)
			r := row{shop: s.shop, preview: preview, took: time.Since(start)}
			if err != nil {
				r.image = "error: " + err.Error()
			} else if preview.Image == "" {
				r.image = "NO IMAGE"
				r.fallback = searchFallback(preview.Name)
			} else {
				r.image = checkImage(ctx, preview.Image)
			}
			rows[i] = r
		}()
	}
	wg.Wait()
	direct, searched := 0, 0
	for _, r := range rows {
		mark := "✗"
		switch {
		case r.image == "ok":
			mark, direct = "✓", direct+1
		case strings.HasPrefix(r.fallback, "ok"), strings.HasPrefix(r.fallback, "search skipped"):
			mark, searched = "~", searched+1
		}
		t.Logf("%s %-16s %5.1fs  shop's picture=%s  name=%q price=%q\n      %s%s", mark, r.shop, r.took.Seconds(), r.image, r.preview.Name, r.preview.Price, r.preview.Image, r.fallback)
	}
	t.Logf("%d of %d with the shop's own picture, %d more from the image search", direct, len(rows), searched)
	if direct+searched < len(rows) {
		t.Errorf("%d shops got no picture at all", len(rows)-direct-searched)
	}
}

// searchFallback runs the image search the app falls back on (AddThings, the backfill)
// for a link's name, waiting its turn with UPCitemdb, and says "ok <picture>" or why not
func searchFallback(name string) string {
	if name == "" {
		return "search: no name to search for"
	}
	// LIVE_NO_SEARCH=1 checks the shops alone, without spending searches
	if os.Getenv("LIVE_NO_SEARCH") != "" {
		return "search skipped, would search " + strconv.Quote(name)
	}
	searchMu.Lock()
	defer searchMu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	images, err := findPictures(ctx, sharedImageSearcher(), name, true)
	if err != nil {
		return "search failed: " + err.Error()
	}
	if len(images) == 0 {
		return "search found nothing"
	}
	if status := checkImage(ctx, images[0]); status != "ok" {
		return "search picture: " + status
	}
	return "ok " + images[0]
}

// searchMu takes the searches one at a time, as the backfill does
var searchMu sync.Mutex

// checkImage loads a picture the way a browser showing it would (no Referer, like the
// app's <img referrerPolicy="no-referrer">), and says "ok" or what went wrong
func checkImage(ctx context.Context, img string) string {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, img, nil)
	if err != nil {
		return err.Error()
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")
	req.Header.Set("Accept", "image/avif,image/webp,image/*,*/*;q=0.8")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return "load failed: " + err.Error()
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Sprintf("load status %d", res.StatusCode)
	}
	if ct := res.Header.Get("Content-Type"); !strings.HasPrefix(ct, "image/") {
		return "not an image: " + ct
	}
	return "ok"
}
