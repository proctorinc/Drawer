// Package crossword is Late Edition (crossword.mattyp.app): a mini crossword a day, raced
// with friends. The puzzles themselves, and their weekly sync, are package
// internal/crossword; this is the app around them.
package crossword

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/ai"
	"drawer-service-backend/internal/apps"
	"drawer-service-backend/internal/config"
	puzzles "drawer-service-backend/internal/crossword"
	"drawer-service-backend/internal/duel"
	"drawer-service-backend/internal/handlers"
	"drawer-service-backend/internal/notifications"
	"errors"
	"time"
)

var App = apps.App{
	Name:   "crossword",
	Routes: routes,
	Start: func(cfg *config.Config, db *sql.DB) {
		if !cfg.CrosswordSync {
			return
		}
		puzzles.StartWeeklySync(db, puzzles.NewScraper(cfg.CrosswordSourceURL), func(ctx context.Context) ai.Talker {
			// No AI titles unless asked for
			if !cfg.CrosswordAITitles {
				return nil
			}
			return duel.LoadTalker(ctx, db, cfg)
		}, func(ctx context.Context, problems []string) error {
			return notifications.AlertAdmins(ctx, db, cfg, puzzles.AlertTitle, problems)
		})
	},
	Tick: tick,
}

// tick syncs the week's puzzles when due (a minute or two then: a request for every clue),
// and checks they're all there
func tick(ctx context.Context, cfg *config.Config, db *sql.DB) error {
	var err error
	if cfg.CrosswordSync {
		src := puzzles.NewScraper(cfg.CrosswordSourceURL)
		err = errors.Join(
			puzzles.RunWeekly(ctx, db, src, time.Now()),
			puzzles.RunFillSoon(ctx, db, src, time.Now()))
		if cfg.CrosswordAITitles {
			err = errors.Join(err, puzzles.RunDescribe(ctx, db, duel.LoadTalker(ctx, db, cfg)))
		}
	}
	// Whether or not the sync's on: if it's off, that's itself worth telling the admins
	return errors.Join(err, puzzles.RunHealth(ctx, db, time.Now(), cfg.CrosswordSync,
		func(problems []string) error {
			return notifications.AlertAdmins(ctx, db, cfg, puzzles.AlertTitle, problems)
		}))
}

func routes(r apps.Routers) {
	crosswordGroup := r.Authed.Group("/crossword")
	crosswordGroup.GET("/me", handlers.HandleGetMiniMembership)
	crosswordGroup.POST("/join", handlers.HandleJoinMini)
	crosswordGroup.GET("/friends", handlers.HandleGetMiniFriends)
	// The puzzles themselves are for players who've joined
	miniPlayers := crosswordGroup.Group("", handlers.MiniJoinRequired)
	miniPlayers.GET("/today", handlers.HandleGetTodaysMini)
	miniPlayers.GET("/archive", handlers.HandleGetMiniArchive)
	miniPlayers.GET("/stats", handlers.HandleGetMiniStats)
	miniPlayers.GET("/:day", handlers.HandleGetMini)
	miniPlayers.GET("/:day/times", handlers.HandleGetMiniTimes)
	miniPlayers.GET("/:day/heatmap", handlers.HandleGetMiniHeatmap)
	miniPlayers.POST("/:day/solve", handlers.HandleSaveMiniSolve)

	r.Admin.GET("/crossword/health", handlers.HandleAdminGetMiniHealth)
}
