package wishlist

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func mustURL(t *testing.T, raw string) *url.URL {
	t.Helper()
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	return u
}

func TestParsePreview(t *testing.T) {
	cases := []struct {
		name, at, body string
		want           Preview
	}{
		{
			name: "open graph, with the shop's name on the title and a relative picture",
			at:   "https://www.rei.com/product/1/strider",
			body: `<html><head>
				<title>ignored</title>
				<meta property="og:site_name" content="REI Co-op">
				<meta property="og:title" content="Strider 12 Sport  Balance Bike | REI Co-op">
				<meta property="og:image" content="/media/strider.jpg">
				<meta property="product:price:amount" content="139.95">
				<meta property="product:price:currency" content="USD">
			</head></html>`,
			want: Preview{URL: "https://www.rei.com/product/1/strider", Name: "Strider 12 Sport Balance Bike", Image: "https://www.rei.com/media/strider.jpg", Price: "$139.95"},
		},
		{
			name: "JSON-LD product in a graph, with a list of offers, beats the tags",
			at:   "https://shop.example.com/p/socks",
			body: `<html><head>
				<meta property="og:title" content="Socks – Shop">
				<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
					{"@type":"WebSite","name":"Shop"},
					{"@type":["Product"],"name":"Wool Hiking Socks","image":[{"@type":"ImageObject","url":"https://cdn.example.com/socks.png"}],
					 "offers":[{"@type":"Offer","price":25,"priceCurrency":"EUR"}]}]}</script>
			</head></html>`,
			want: Preview{URL: "https://shop.example.com/p/socks", Name: "Wool Hiking Socks", Image: "https://cdn.example.com/socks.png", Price: "€25"},
		},
		{
			name: "Amazon's own markup, and its link tidied to /dp/",
			at:   "https://www.amazon.com/Sony-Headphones/dp/B09XS7JWHH/ref=sr_1_3?keywords=sony&qid=1",
			body: `<html><head><title>Amazon.com: Sony WH-1000XM5 : Electronics</title></head><body>
				<span id="productTitle">
					Sony WH-1000XM5 Wireless Headphones
				</span>
				<img id="landingImage" src="https://m.media-amazon.com/small.jpg" data-old-hires="https://m.media-amazon.com/big.jpg">
			</body></html>`,
			want: Preview{URL: "https://www.amazon.com/dp/B09XS7JWHH", Name: "Sony WH-1000XM5 Wireless Headphones", Image: "https://m.media-amazon.com/big.jpg"},
		},
		{
			name: "a page that only names its shop, with its logo for a picture",
			at:   "https://www.allbirds.com/collections/mens",
			body: `<meta property="og:site_name" content="Allbirds"><meta property="og:title" content="Allbirds">
				<meta property="og:image" content="https://www.allbirds.com/cdn/shop/files/logo-seo.jpg?v=1">`,
			want: Preview{URL: "https://www.allbirds.com/collections/mens"},
		},
		{
			name: "just a title",
			at:   "https://example.com/thing",
			body: `<html><head><title> A Thing </title></head></html>`,
			want: Preview{URL: "https://example.com/thing", Name: "A Thing"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := parsePreview(tc.body, mustURL(t, tc.at))
			if got != tc.want {
				t.Errorf("got  %+v\nwant %+v", got, tc.want)
			}
		})
	}
}

func TestTidyURL(t *testing.T) {
	for in, want := range map[string]string{
		"https://amazon.com/gp/product/B0BSHF7WHW?psc=1":                 "https://www.amazon.com/dp/B0BSHF7WHW",
		"https://smile.amazon.co.uk/Some-Book/dp/0143127748/ref=x":       "https://www.amazon.co.uk/dp/0143127748",
		"https://www.amazon.com/s?k=lego":                                "https://www.amazon.com/s?k=lego",
		"https://www.target.com/p/thing/-/A-123?preselect=1#reviews-pdp": "https://www.target.com/p/thing/-/A-123?preselect=1#reviews-pdp",
	} {
		if got := tidyURL(mustURL(t, in)).String(); got != want {
			t.Errorf("%s: %s, want %s", in, got, want)
		}
	}
}

func TestLinkFor(t *testing.T) {
	for _, tc := range []struct{ pasted, landed, want string }{
		{"https://amzn.to/3xYz", "https://www.amazon.com/Kite/dp/B000000001?tag=x", "https://www.amazon.com/dp/B000000001"},
		{"https://www.allbirds.com/products/tree-runners", "https://www.allbirds.com/collections/mens", "https://www.allbirds.com/products/tree-runners"},
		{"https://www.amazon.com/Kite/dp/B000000001?ref=x", "https://www.amazon.com/Kite/dp/B000000001?ref=x", "https://www.amazon.com/dp/B000000001"},
	} {
		if got := linkFor(mustURL(t, tc.pasted), mustURL(t, tc.landed)); got != tc.want {
			t.Errorf("%s → %s: %s, want %s", tc.pasted, tc.landed, got, tc.want)
		}
	}
}

func TestShortName(t *testing.T) {
	for in, want := range map[string]string{
		"Sony WH-1000XM5 Wireless Industry Leading Noise Canceling Headphones, Auto NC Optimizer, 30 Hour Battery": "Sony WH-1000XM5 Wireless Industry Leading Noise Canceling Headphones",
		"Apple 2023 MacBook Pro Laptop with Apple M2 Pro chip: 16.2-inch Liquid Retina XDR Display, 16GB":          "Apple 2023 MacBook Pro Laptop with Apple M2 Pro chip",
		"Wool Hiking Socks, Medium": "Wool Hiking Socks, Medium",
	} {
		if got := shortName(in); got != want {
			t.Errorf("%q: %q, want %q", in, got, want)
		}
	}
}

func TestFormatPrice(t *testing.T) {
	for _, tc := range []struct{ amount, currency, want string }{
		{"40.00", "USD", "$40"},
		{"$1,299.5", "", "$1299.50"},
		{"19.99", "gbp", "£19.99"},
		{"100", "CHF", "100 CHF"},
		{"free", "USD", ""},
		{"0", "USD", ""},
	} {
		if got := formatPrice(tc.amount, tc.currency); got != tc.want {
			t.Errorf("%q %q: %q, want %q", tc.amount, tc.currency, got, tc.want)
		}
	}
}

// A link (or a redirect) to this machine or its network is refused before connecting
func TestPreviewRefusesPrivateAddresses(t *testing.T) {
	hit := false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hit = true
		w.Header().Set("Content-Type", "text/html")
		w.Write([]byte(`<title>secret</title>`))
	}))
	defer srv.Close()

	p := newPreviewer(false)
	for _, link := range []string{srv.URL, "http://localhost/", "http://169.254.169.254/latest/meta-data/", "http://10.0.0.1/"} {
		u, _ := cleanLink(link)
		if _, err := p.fetch(context.Background(), u); !errors.Is(err, errBlocked) {
			t.Errorf("%s: %v, want it blocked", link, err)
		}
	}
	if hit {
		t.Error("the local server was reached")
	}
	// The endpoint itself still answers, with the link and nothing found
	got, err := p.Preview(context.Background(), srv.URL)
	if err != nil || got.Name != "" || got.URL != srv.URL {
		t.Errorf("preview of a blocked link: %+v, %v", got, err)
	}

	for _, ip := range []string{"127.0.0.1", "10.1.2.3", "192.168.0.1", "172.16.0.1", "100.64.0.1", "169.254.169.254", "::1", "fe80::1", "0.0.0.0"} {
		if !privateIP(net.ParseIP(ip)) {
			t.Errorf("%s should count as private", ip)
		}
	}
	if privateIP(net.ParseIP("93.184.216.34")) {
		t.Error("a public address counts as private")
	}
}

func TestPreviewFetches(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("/go", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/shop/kite", http.StatusFound)
	})
	mux.HandleFunc("/shop/kite", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write([]byte(`<meta property="og:title" content="Rainbow Kite"><meta property="og:image" content="img/kite.jpg">`))
	})
	mux.HandleFunc("/file", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/pdf")
		w.Write([]byte("%PDF"))
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()

	p := newPreviewer(true)
	got, err := p.Preview(context.Background(), srv.URL+"/go")
	if err != nil {
		t.Fatal(err)
	}
	// The picture is found where the redirect landed; the link stays the one pasted
	if got.Name != "Rainbow Kite" || got.Image != srv.URL+"/shop/img/kite.jpg" || got.URL != srv.URL+"/go" {
		t.Errorf("after the redirect: %+v", got)
	}
	if got, _ := p.Preview(context.Background(), srv.URL+"/file"); got.Name != "" {
		t.Errorf("a PDF previewed as %+v", got)
	}
	if _, err := p.Preview(context.Background(), "javascript:alert(1)"); err == nil || !strings.Contains(err.Error(), "link") {
		t.Errorf("a javascript: link: %v", err)
	}
}

// Amazon's app shares a sentence and a title around its link
func TestCleanLinkFromShareText(t *testing.T) {
	for in, want := range map[string]string{
		"Check out this item on Amazon\n\nSony WH-1000XM5 Headphones\nhttps://a.co/d/0aBcDeF": "https://a.co/d/0aBcDeF",
		"Sony WH-1000XM5 Headphones https://a.co/d/0aBcDeF.":                                  "https://a.co/d/0aBcDeF",
		"amazon.com/dp/B000000001": "https://amazon.com/dp/B000000001",
	} {
		u, err := cleanLink(in)
		if err != nil || u.String() != want {
			t.Errorf("%q: %v %v, want %s", in, u, err, want)
		}
	}
	if _, err := cleanLink("just some words"); err == nil {
		t.Error("words with no link were taken as a link")
	}
}

// A short link whose Amazon product page turns us away keeps the product's link
func TestPreviewKeepsAmazonProductFromShortLink(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.Host, "www.amazon.com") {
			http.Error(w, "robot check", http.StatusServiceUnavailable)
			return
		}
		http.Redirect(w, r, "http://www.amazon.com/Kite/dp/B000000001?ref_=cm_sw_r", http.StatusMovedPermanently)
	}))
	defer srv.Close()

	p := newPreviewer(true)
	// Every address goes to the test server, Amazon's included
	addr := srv.Listener.Addr().String()
	p.client.Transport = &http.Transport{DialContext: func(ctx context.Context, network, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, network, addr)
	}}

	got, err := p.Preview(context.Background(), "Check out this item on Amazon\nKite "+srv.URL+"/d/0aBcDeF")
	if err != nil {
		t.Fatal(err)
	}
	if got.URL != "https://www.amazon.com/dp/B000000001" {
		t.Errorf("short link's preview: %+v", got)
	}
}

// Shops that keep their pages from previewers still name the thing in its link
func TestNameFromLink(t *testing.T) {
	for in, want := range map[string]string{
		"https://www.costco.com/apple-airpods-pro-2-wireless-earbuds.product.4000118614.html":        "apple airpods pro 2 wireless earbuds",
		"https://www.costco.com/p/-/airpods-5-with-wireless-charging-case/4000189619":                "airpods 5 with wireless charging case",
		"https://www.bestbuy.com/site/apple-airpods-pro-white/6394628.p?skuId=6394628":               "apple airpods pro white",
		"https://www.bestbuy.com/product/apple-airpods-pro-2nd-generation-white/JJ8ZH6TPSW":          "apple airpods pro 2nd generation white",
		"https://www.homedepot.com/p/DEWALT-20V-MAX-Cordless-1-2-in-Drill-Driver-DCD771C2/204279858": "dewalt 20v max cordless 1 2 in drill driver dcd771c2",
		"https://www.lowes.com/pd/CRAFTSMAN-V20-20-volt-Max-Cordless-Drill/5004861567":               "craftsman v20 20 volt max cordless drill",
		"https://www.nordstrom.com/s/stanley-the-quencher-h2-0-flowstate-40-ounce-tumbler/7113392":   "stanley the quencher h2 0 flowstate 40 ounce tumbler",
		"https://www.williams-sonoma.com/products/kitchenaid-artisan-stand-mixer/":                   "kitchenaid artisan stand mixer",
		"https://www.dyson.com/vacuum-cleaners/cordless/v15/detect-yellow":                           "detect yellow",
		"https://www.sephora.com/product/lip-sleeping-mask-P420652":                                  "lip sleeping mask",
		"https://www.kohls.com/product/prd-8757628/nintendo-switch-2-gaming-console.jsp":             "nintendo switch 2 gaming console",
		"https://www.amazon.com/dp/B0BDHWDR12":                                                       "",
	} {
		if got := nameFromLink(mustURL(t, in)); got != want {
			t.Errorf("%s: %q, want %q", in, got, want)
		}
	}
}

// A shop that turns the preview away still gives back the link's name
func TestPreviewNamesBlockedPageFromLink(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "Access Denied", http.StatusForbidden)
	}))
	defer srv.Close()

	got, err := newPreviewer(true).Preview(context.Background(), srv.URL+"/p/DEWALT-20V-MAX-Drill-Driver/204279858")
	if err != nil {
		t.Fatal(err)
	}
	if got.Name != "dewalt 20v max drill driver" || got.Image != "" || got.URL != srv.URL+"/p/DEWALT-20V-MAX-Drill-Driver/204279858" {
		t.Errorf("blocked page's preview: %+v", got)
	}
}
