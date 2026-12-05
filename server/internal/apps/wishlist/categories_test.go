package wishlist

import "testing"

func TestCategoryOf(t *testing.T) {
	cases := []struct {
		name, link string
		want       Category
	}{
		{"Cozy Wool Socks, 3 pairs", "", CategoryClothing},
		{"Patagonia Better Sweater Fleece Jacket - Men's M", "", CategoryClothing},
		{"Carhartt beanie (brown)", "", CategoryClothing},
		{"Matching Christmas pajamas", "", CategoryClothing},
		{"New Balance 990v6", "", CategoryShoes},
		{"Birkenstock Boston clogs", "", CategoryShoes},
		{"UGG slippers size 8", "", CategoryShoes},
		{"Leather wallet", "", CategoryBags},
		{"Kånken backpack", "", CategoryBags},
		{"Ray-Ban sunglasses", "", CategoryBags},
		{"Gold hoop earrings", "", CategoryJewelry},
		{"Mejuri necklace", "", CategoryJewelry},
		{"Seiko watch", "", CategoryJewelry},
		{"Apple Watch Series 10", "", CategoryTech},
		{"Drunk Elephant Protini moisturizer", "", CategoryBeauty},
		{"Dyson Airwrap", "", CategoryBeauty},
		{"Sol de Janeiro perfume mist", "", CategoryBeauty},
		{"AirPods Pro 2", "", CategoryTech},
		{"Kindle Paperwhite", "", CategoryTech},
		{"Ring doorbell", "", CategoryTech},
		{"Instax Mini film 2-pack", "", CategoryTech},
		{"Nintendo Switch 2", "", CategoryGaming},
		{"Zelda: Tears of the Kingdom", "", CategoryGaming},
		{"PS5 DualSense controller", "", CategoryGaming},
		{"LEGO Millennium Falcon", "", CategoryToys},
		{"Jellycat bunny", "", CategoryToys},
		{"Catan board game", "", CategoryToys},
		{"1000 piece puzzle", "", CategoryToys},
		{"Baby Yoda plush", "", CategoryToys},
		{"Fourth Wing hardcover", "", CategoryBooks},
		{"Salt Fat Acid Heat cookbook", "", CategoryBooks},
		{"Coffee table book about national parks", "", CategoryBooks},
		{"One Piece manga vol 1-10", "", CategoryBooks},
		{"Taylor Swift Folklore vinyl", "", CategoryMusic},
		{"Fender acoustic guitar", "", CategoryMusic},
		{"Barefoot Dreams throw blanket", "", CategoryHome},
		{"String lights for the patio", "", CategoryHome},
		{"Linen duvet cover, queen", "", CategoryHome},
		{"Monstera plant", "", CategoryHome},
		{"Le Creuset Dutch oven", "", CategoryKitchen},
		{"Stanley Quencher 40oz tumbler", "", CategoryKitchen},
		{"Nespresso Vertuo", "", CategoryKitchen},
		{"Wine glasses (set of 4)", "", CategoryKitchen},
		{"Instant Pot", "", CategoryKitchen},
		{"Yoga mat", "", CategorySports},
		{"Pickleball paddles", "", CategorySports},
		{"Golf driver", "", CategorySports},
		{"Two-person camping tent", "", CategorySports},
		{"Watercolor paint set", "", CategoryCrafts},
		{"Leuchtturm1917 dotted notebook", "", CategoryCrafts},
		{"Crochet kit for beginners", "", CategoryCrafts},
		{"DeWalt cordless drill", "", CategoryTools},
		{"Leatherman multitool", "", CategoryTools},
		{"Baby onesies 6-12m", "", CategoryBaby},
		{"UPPAbaby Vista stroller", "", CategoryBaby},
		{"Dog sweater", "", CategoryPets},
		{"Cat tree", "", CategoryPets},
		{"Bag of dog treats", "", CategoryPets},
		{"Dark chocolate truffles", "", CategoryFood},
		{"Bottle of bourbon", "", CategoryFood},
		{"Hot sauce sampler", "", CategoryFood},
		{"Concert tickets", "", CategoryExperience},
		{"Pottery class for two", "", CategoryExperience},
		{"Spa day", "", CategoryExperience},
		{"Spotify Premium for a year", "", CategoryExperience},
		{"Target gift card", "", CategoryGiftCard},
		{"Money for my college fund", "", CategoryGiftCard},
		{"Money clip", "", CategoryBags},
		{"Surprise me!", "", CategoryOther},
		{"", "", CategoryOther},

		// The link's words, when the name says nothing
		{"This one!", "https://www.etsy.com/listing/123/handmade-ceramic-mug", CategoryKitchen},
		// The shop, when neither does
		{"The blue one", "https://www.sephora.com/product/P123", CategoryBeauty},
		{"Something from here", "rei.com", CategorySports},
		{"The green one", "https://shop.lululemon.com/p/x/123", CategoryClothing},
		// The name beats the shop
		{"Gift card", "https://www.rei.com/product/1", CategoryGiftCard},
		// The shop breaks a tie: a gold mug from a jeweler's is still a mug, but a
		// plain "gold" thing from one is jewelry
		{"Gold", "https://www.mejuri.com/shop/x", CategoryJewelry},
		// Amazon says nothing about what a thing is
		{"Thing", "https://www.amazon.com/dp/B000", CategoryOther},
	}
	for _, c := range cases {
		if got := CategoryOf(c.name, c.link); got != c.want {
			t.Errorf("CategoryOf(%q, %q) = %s, want %s", c.name, c.link, got, c.want)
		}
	}
}

func TestSingular(t *testing.T) {
	for in, want := range map[string]string{
		"socks": "sock", "boxes": "box", "puppies": "puppy", "dresses": "dress", "glasses": "glass",
		"watches": "watch", "dress": "dress", "bus": "bus", "pjs": "pjs", "shoes": "shoe",
	} {
		if got := singular(in); got != want {
			t.Errorf("singular(%q) = %q, want %q", in, got, want)
		}
	}
}
