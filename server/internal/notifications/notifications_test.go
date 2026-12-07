package notifications

import (
	"crypto/ecdh"
	"crypto/rand"
	"database/sql"
	"drawer-service-backend/internal/config"
	"drawer-service-backend/internal/db/models"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/SherClockHolmes/webpush-go"
	_ "github.com/mattn/go-sqlite3"
)

// browserKeys returns the p256dh and auth values a real browser subscription carries
func browserKeys(t *testing.T) (string, string) {
	key, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	auth := make([]byte, 16)
	rand.Read(auth)
	enc := base64.RawURLEncoding
	return enc.EncodeToString(key.PublicKey().Bytes()), enc.EncodeToString(auth)
}

func TestSendNotificationToUser(t *testing.T) {
	pushService := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/gone":
			w.WriteHeader(http.StatusGone)
		case "/old-key":
			w.WriteHeader(http.StatusForbidden)
			w.Write([]byte("the VAPID credentials in the authorization header do not correspond to the credentials used to create the subscriptions."))
		case "/rejected":
			w.WriteHeader(http.StatusForbidden)
			w.Write([]byte("BadJwtToken"))
		default:
			w.WriteHeader(http.StatusCreated)
		}
	}))
	defer pushService.Close()

	db, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	// Every connection to :memory: is a database of its own: keep to one
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(`CREATE TABLE push_subscriptions (id TEXT, user_id TEXT, endpoint TEXT UNIQUE, p256dh TEXT, auth TEXT, created_at TIMESTAMP, app TEXT NOT NULL DEFAULT 'doodle');
		CREATE TABLE notification_settings (user_id TEXT, app TEXT, paused INTEGER, PRIMARY KEY (user_id, app))`); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/ok", "/gone", "/old-key", "/rejected"} {
		p256dh, auth := browserKeys(t)
		if _, err := db.Exec(`INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth) VALUES (?, 'ann', ?, ?, ?)`,
			path, pushService.URL+path, p256dh, auth); err != nil {
			t.Fatal(err)
		}
	}

	private, public, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	cfg := &config.Config{VAPIDPublicKey: public, VAPIDPrivateKey: private, VAPIDSubject: "https://example.com"}

	delivered, err := DeliverToUser(db, "ann", models.NotificationData{Title: "hi"}, cfg)
	if delivered != 1 {
		t.Errorf("want 1 delivered, got %d", delivered)
	}
	if err == nil || !strings.Contains(err.Error(), "403") || strings.Contains(err.Error(), "410") {
		t.Errorf("want only the 403 reported, got %v", err)
	}

	var remaining []string
	rows, err := db.Query(`SELECT id FROM push_subscriptions ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		rows.Scan(&id)
		remaining = append(remaining, id)
	}
	if strings.Join(remaining, ",") != "/ok,/rejected" {
		t.Errorf("want the gone and old-key subscriptions deleted, remaining: %v", remaining)
	}
}

func TestSendNotificationToUserWithoutKeys(t *testing.T) {
	err := SendNotificationToUser(nil, "ann", models.NotificationData{}, &config.Config{})
	if err == nil || !strings.Contains(err.Error(), "VAPID") {
		t.Errorf("want a VAPID configuration error, got %v", err)
	}
}

// One app's notifications reach only that app's subscriptions, and none while it's paused
func TestDeliverToApp(t *testing.T) {
	hits := map[string]int{}
	pushService := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits[r.URL.Path]++
		w.WriteHeader(http.StatusCreated)
	}))
	defer pushService.Close()

	db, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(`CREATE TABLE push_subscriptions (id TEXT, user_id TEXT, endpoint TEXT UNIQUE, p256dh TEXT, auth TEXT, created_at TIMESTAMP, app TEXT NOT NULL DEFAULT 'doodle');
		CREATE TABLE notification_settings (user_id TEXT, app TEXT, paused INTEGER, PRIMARY KEY (user_id, app))`); err != nil {
		t.Fatal(err)
	}
	for _, app := range []string{AppDoodle, AppWishlist} {
		p256dh, auth := browserKeys(t)
		if _, err := db.Exec(`INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, app) VALUES (?, 'ann', ?, ?, ?, ?)`,
			app, pushService.URL+"/"+app, p256dh, auth, app); err != nil {
			t.Fatal(err)
		}
	}
	private, public, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	cfg := &config.Config{VAPIDPublicKey: public, VAPIDPrivateKey: private, VAPIDSubject: "https://example.com"}

	if n, err := DeliverToApp(db, AppWishlist, "ann", models.NotificationData{Title: "hi"}, cfg); n != 1 || err != nil {
		t.Fatalf("wishlist: %d delivered, %v", n, err)
	}
	if hits["/wishlist"] != 1 || hits["/doodle"] != 0 {
		t.Fatalf("want only the wishlist device, got %v", hits)
	}
	if n, err := DeliverToUser(db, "ann", models.NotificationData{Title: "hi"}, cfg); n != 1 || err != nil {
		t.Fatalf("doodle: %d delivered, %v", n, err)
	}
	if hits["/wishlist"] != 1 || hits["/doodle"] != 1 {
		t.Fatalf("want only the doodle device, got %v", hits)
	}

	if _, err := db.Exec(`INSERT INTO notification_settings (user_id, app, paused) VALUES ('ann', 'wishlist', 1)`); err != nil {
		t.Fatal(err)
	}
	if n, err := DeliverToApp(db, AppWishlist, "ann", models.NotificationData{Title: "hi"}, cfg); n != 0 || err != nil {
		t.Fatalf("paused wishlist: %d delivered, %v", n, err)
	}
	if n, _ := DeliverToUser(db, "ann", models.NotificationData{Title: "hi"}, cfg); n != 1 {
		t.Fatalf("pausing wishlist paused the doodle too")
	}
}
