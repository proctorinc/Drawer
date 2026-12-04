package config

import (
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	Port        string
	DatabaseURL string
	// Origins the browser app is served from (ALLOWED_ORIGINS, comma-separated), e.g.
	// doodle.mattyp.app and crossword.mattyp.app. The first is the app's main address.
	AllowedOrigins []string
	Env            string
	ClerkSecretKey string
	DevUserEmail   string
	// Development only: skip Clerk and sign every request in as the seeded admin, user1
	DevAuthBypass bool
	// Who DEV_AUTH_BYPASS signs you in as; defaults to the seeded admin, user1
	DevAuthUserID string
	// Development only: false keeps drawer.db as it is (say, a copy of production)
	// instead of wiping and reseeding it on every start
	DevSeedData     bool
	EventsFakeNow   string // Non-production only: pretend "now" is this date for events
	EventsNotify    bool   // Also send event push broadcasts outside production (always on in production)
	S3BucketName    string
	S3BucketRegion  string
	AwsAccessKey    string
	AwsSecretKey    string
	VAPIDPrivateKey string
	VAPIDPublicKey  string
	VAPIDSubject    string
	// Fallback OpenAI key for the AI judges, used when none is saved in the admin screen
	OpenAIAPIKey string
	// Optional: another OpenAI-compatible endpoint (a proxy or gateway), e.g. https://example.com/v1
	OpenAIBaseURL string
	// Shared secret Cloud Scheduler sends to the cron tick endpoint; unset turns the endpoint off
	CronSecret string
	// false stops the weekly mini crossword scrape, at start and on the cron tick. Off
	// without a CrosswordSourceURL.
	CrosswordSync bool
	// The answer site the mini crossword scrape reads (CROSSWORD_SOURCE_URL; see
	// crossword.Scraper). Kept out of the repo.
	CrosswordSourceURL string
	// true lets the AI write titles and themes for the minis on each sync
	// (CROSSWORD_AI_TITLES; see crossword.Details). Off by default.
	CrosswordAITitles bool
	// Which apps this server serves (APP: "all", or names like "doodle" or
	// "doodle,crossword"; see package apps). Defaults to all.
	Apps string
}

func LoadConfig() *Config {
	if err := godotenv.Load(); err != nil {
		log.Println("No .env file found, using environment variables")
	}

	env := getEnv("ENV", "production")
	var dbURL string
	if env == "production" {
		// For production, use Turso
		tursoURL := getEnv("TURSO_DATABASE_URL", "<turso db url>")
		tursoToken := getEnv("TURSO_AUTH_TOKEN", "<turso auth token>")

		if tursoURL == "" || tursoToken == "" {
			log.Fatal("Both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are required in production")
		}

		// Format the URL with the auth token
		dbURL = fmt.Sprintf("%s?authToken=%s", tursoURL, tursoToken)
	} else {
		// For development, use local SQLite
		dbURL = "file:drawer.db?cache=shared&_journal=WAL&_timeout=5000"
	}

	devAuthBypass := getEnv("DEV_AUTH_BYPASS", "") == "true"
	if devAuthBypass && env != "development" {
		log.Fatal("DEV_AUTH_BYPASS only works with ENV=development")
	}

	clerkSecretKey := getEnv("CLERK_SECRET_KEY", "")
	if clerkSecretKey == "" && !devAuthBypass {
		log.Fatal("CLERK_SECRET_KEY is required")
	}

	var allowedOrigins []string
	for _, origin := range strings.Split(getEnv("ALLOWED_ORIGINS", "http://localhost:3000"), ",") {
		if origin = strings.TrimRight(strings.TrimSpace(origin), "/"); origin != "" {
			allowedOrigins = append(allowedOrigins, origin)
		}
	}
	if len(allowedOrigins) == 0 {
		log.Fatal("ALLOWED_ORIGINS has no origins")
	}

	cfg := &Config{
		Port:            getEnv("PORT", "8080"),
		DatabaseURL:     dbURL,
		AllowedOrigins:  allowedOrigins,
		Env:             env,
		ClerkSecretKey:  clerkSecretKey,
		DevUserEmail:    getEnv("DEV_USER_EMAIL", ""),
		DevAuthBypass:   devAuthBypass,
		DevAuthUserID:   getEnv("DEV_AUTH_USER_ID", "user1"),
		DevSeedData:     getEnv("DEV_SEED_DATA", "true") != "false",
		EventsFakeNow:   getEnv("EVENTS_FAKE_NOW", ""),
		EventsNotify:    getEnv("EVENT_NOTIFICATIONS_ENABLED", "") == "true",
		S3BucketName:    getEnv("S3_BUCKET_NAME", ""),
		S3BucketRegion:  getEnv("S3_BUCKET_REGION", ""),
		AwsAccessKey:    getEnv("AWS_ACCESS_KEY_ID", ""),
		AwsSecretKey:    getEnv("AWS_SECRET_ACCESS_KEY", ""),
		VAPIDPrivateKey: getEnv("VAPID_PRIVATE_KEY", ""),
		VAPIDPublicKey:  getEnv("VAPID_PUBLIC_KEY", ""),
		// Contact for push services: an https URL or an email address. webpush-go
		// adds "mailto:" to anything that isn't https, and Apple rejects an empty one.
		VAPIDSubject:       strings.TrimPrefix(getEnv("VAPID_SUBJECT", allowedOrigins[0]), "mailto:"),
		OpenAIAPIKey:       getEnv("OPENAI_API_KEY", ""),
		OpenAIBaseURL:      getEnv("OPENAI_BASE_URL", ""),
		CronSecret:         getEnv("CRON_SECRET", ""),
		CrosswordSync:      getEnv("CROSSWORD_SYNC", "true") != "false",
		CrosswordSourceURL: getEnv("CROSSWORD_SOURCE_URL", ""),
		CrosswordAITitles:  getEnv("CROSSWORD_AI_TITLES", "false") == "true",
		Apps:               getEnv("APP", "all"),
	}
	if cfg.CrosswordSync && cfg.CrosswordSourceURL == "" {
		log.Println("CROSSWORD_SOURCE_URL is unset: the mini crossword sync is off")
		cfg.CrosswordSync = false
	}
	return cfg
}

// Helper function to get environment variable with a default value
func getEnv(key string, defaultValue string) string {
	if value, exists := os.LookupEnv(key); exists {
		return value
	}
	return defaultValue
}
