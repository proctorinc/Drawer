package main

import (
	"context"
	"drawer-service-backend/internal/ai"
	"drawer-service-backend/internal/config"
	"drawer-service-backend/internal/crossword"
	"drawer-service-backend/internal/db"
	"drawer-service-backend/internal/duel"
	"drawer-service-backend/internal/notifications"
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

	notifications.StartEventNotifier(cfg, repo)
	duel.StartReminders(cfg, repo)
	if cfg.CrosswordSync {
		crossword.StartWeeklySync(repo, crossword.NewScraper(cfg.CrosswordSourceURL), func(ctx context.Context) ai.Talker {
			// No AI titles unless asked for
			if !cfg.CrosswordAITitles {
				return nil
			}
			return duel.LoadTalker(ctx, repo, cfg)
		}, func(ctx context.Context, problems []string) error {
			return notifications.AlertAdmins(ctx, repo, cfg, crossword.AlertTitle, problems)
		})
	}

	// --- Gin Router Setup ---
	router := routes.InitRouter(cfg, repo)

	log.Printf("Server listening on port %s", cfg.Port)
	if err := router.Run(":" + cfg.Port); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("Failed to run server: %v", err)
	}

	log.Println("Server stopped.")
}
