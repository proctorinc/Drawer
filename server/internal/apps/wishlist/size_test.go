package wishlist

import "testing"

func TestSizeFor(t *testing.T) {
	shoes := map[string]string{"size": "8"}
	sizeFor(CategoryShoes, shoes)
	if shoes["shoe_size"] != "8" || shoes["size"] != "" {
		t.Errorf("shoes: %v", shoes)
	}
	// Its own size already answered: the plain one stays as it is
	ring := map[string]string{"size": "7", "ring_size": "6"}
	sizeFor(CategoryJewelry, ring)
	if ring["ring_size"] != "6" || ring["size"] != "7" {
		t.Errorf("ring: %v", ring)
	}
	shirt := map[string]string{"size": "M"}
	sizeFor(CategoryClothing, shirt)
	if shirt["size"] != "M" {
		t.Errorf("shirt: %v", shirt)
	}
}
