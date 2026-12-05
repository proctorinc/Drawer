package main

import (
	"drawer-service-backend/internal/apps"
	"drawer-service-backend/internal/apps/crossword"
	"drawer-service-backend/internal/apps/doodle"
	"drawer-service-backend/internal/apps/wishlist"
	"drawer-service-backend/internal/config"
	"drawer-service-backend/internal/db"
	"drawer-service-backend/internal/routes"
	"errors"
	"log"
	"net/http"

	"github.com/clerk/clerk-sdk-go/v2"
)

func main() {
	cfg := config.LoadConfig()
	clerk.SetKey(cfg.ClerkSecretKey)

	repo, err := db.InitDB(cfg)

	if err != nil {
		log.Fatalf("CRITICAL: Database initialization failed: %v", err)
	}

	// Defer closing the database connection pool on application exit
	defer func() {
		if err := repo.Close(); err != nil {
			log.Printf("Error closing database connection pool: %v", err)
		} else {
			log.Println("Database connection pool closed.")
		}
	}()

	if cfg.Env == "development" {
		log.Println("Running in development mode")
	} else {
		log.Println("Running in production mode")
	}

	// The apps this server runs (APP): each starts its own tickers and adds its own routes
	enabled, err := apps.Select(cfg.Apps, doodle.App, crossword.App, wishlist.App)
	if err != nil {
		log.Fatalf("CRITICAL: %v", err)
	}
	log.Printf("Serving apps: %s", apps.Names(enabled))
	for _, app := range enabled {
		if app.Start != nil {
			app.Start(cfg, repo)
		}
	}

	// --- Gin Router Setup ---
	router := routes.InitRouter(cfg, repo, enabled)

	log.Printf("Server listening on port %s", cfg.Port)
	if err := router.Run(":" + cfg.Port); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("Failed to run server: %v", err)
	}

	log.Println("Server stopped.")
}
