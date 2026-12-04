// Package doodle is the Daily Doodle (doodle.mattyp.app): a prompt a day to draw, the feed
// of everyone's drawings, the AI judge, events and duels.
package doodle

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/apps"
	"drawer-service-backend/internal/config"
	"drawer-service-backend/internal/duel"
	"drawer-service-backend/internal/handlers"
	"drawer-service-backend/internal/middleware"
	"drawer-service-backend/internal/notifications"
	"errors"
	"time"
)

var App = apps.App{
	Name:   "doodle",
	Routes: routes,
	Start: func(cfg *config.Config, db *sql.DB) {
		notifications.StartEventNotifier(cfg, db)
		duel.StartReminders(cfg, db)
	},
	Tick: func(ctx context.Context, cfg *config.Config, db *sql.DB) error {
		return errors.Join(
			notifications.RunEventNotifier(ctx, cfg, db),
			notifications.RunDailyPromptNotifier(ctx, cfg, db),
			duel.RemindOrExpire(ctx, db, cfg, time.Now()),
		)
	},
}

func routes(r apps.Routers) {
	authGroup := r.Authed

	submissionGroup := authGroup.Group("/submission")
	submissionGroup.GET("/daily", handlers.HandleGetDailyPrompt)
	submissionGroup.POST("/daily", handlers.HandleSubmitDailyPrompt)
	submissionGroup.POST("/daily/start", handlers.HandleStartDailyDrawing)
	submissionGroup.GET("/daily/unfinished", handlers.HandleGetUnfinishedPrompt)
	submissionGroup.GET("/redos", handlers.HandleGetRedos)
	submissionGroup.POST("/redos/:id/reset", handlers.HandleResetRedoDay)
	submissionGroup.GET("/:id", handlers.HandleGetSubmissionByID)
	submissionGroup.POST("/:id/comment", handlers.HandleAddCommentToSubmission)
	submissionGroup.POST("/:id/reaction", handlers.HandleSubmissionToggleReaction)
	submissionGroup.POST("/:id/favorite", handlers.HandleSubmissionToggleFavorite)
	submissionGroup.POST("/:id/comment/:reactionId/reaction", handlers.HandleCommentToggleReaction)
	submissionGroup.DELETE("/:id/comment/:commentId", handlers.HandleDeleteComment)

	authGroup.GET("/feed", handlers.HandleGetFeed)
	authGroup.GET("/feed/:day", handlers.HandleGetFeedDay)

	authGroup.GET("/activity", handlers.HandleGetActivity)
	authGroup.POST("/activity/view", handlers.HandlePostActivity)
	authGroup.POST("/favorite/swap", handlers.HandleSwapFavoriteOrder)

	authGroup.POST("/prompt/suggest", handlers.SuggestPrompt)

	authGroup.GET("/ai/judge/today", handlers.HandleGetTodaysJudge)
	authGroup.GET("/ai/judge/today/intro", handlers.HandleGetTodaysJudgeIntro)
	authGroup.POST("/ai/judge/today/pledge", handlers.HandleSaveJudgePledge)
	authGroup.GET("/ai/judge/today/pledges", handlers.HandleGetTodaysPledges)
	authGroup.GET("/ai/judges/names", handlers.HandleListAIJudgeNames)
	authGroup.POST("/ai/reviews/:submissionId/heard", handlers.HandleMarkAIReviewHeard)
	authGroup.GET("/ai/reviews/:submissionId/tips", handlers.HandleGetAIReviewTips)
	authGroup.GET("/events/active", handlers.HandleGetActiveEvent)
	authGroup.GET("/events/upcoming", handlers.HandleGetUpcomingEvent)
	authGroup.GET("/events/:slug/leaderboard", handlers.HandleGetEventLeaderboard)
	authGroup.GET("/events/:slug/recap", handlers.HandleGetEventRecap)

	// The beta zone: features tried out with a few people first
	betaGroup := authGroup.Group("/beta")
	betaGroup.Use(middleware.BetaRequired(r.DB))
	betaGroup.GET("/duels", handlers.HandleListDuels)
	betaGroup.POST("/duels", handlers.HandleCreateDuel)
	betaGroup.GET("/duels/:id", handlers.HandleGetDuel)
	betaGroup.POST("/duels/:id/start", handlers.HandleStartDuelDrawing)
	betaGroup.POST("/duels/:id/drawing", handlers.HandleSubmitDuelDrawing)
	betaGroup.POST("/duels/:id/guess", handlers.HandleDuelGuess)
	betaGroup.POST("/duels/:id/nudge", handlers.HandleNudgeDuel)
	betaGroup.POST("/duels/:id/cancel", handlers.HandleCancelDuel)

	adminGroup := r.Admin
	adminGroup.POST("/prompt", handlers.HandleCreatePrompt)
	adminGroup.GET("/action-stats", handlers.HandleGetAdminActionStats)
	adminGroup.GET("/prompt-suggestions", handlers.GetAllPromptSuggestions)
	adminGroup.POST("/prompt-suggestions/:id/accept", handlers.HandleAcceptPromptSuggestion)
	adminGroup.DELETE("/prompt-suggestions/:id", handlers.HandleDismissPromptSuggestion)
	adminGroup.GET("/events", handlers.HandleAdminListEvents)
	adminGroup.POST("/events", handlers.HandleAdminCreateEvent)
	adminGroup.PUT("/events/:id", handlers.HandleAdminUpdateEvent)
	adminGroup.GET("/events/:id/stats", handlers.HandleAdminEventStats)
	adminGroup.GET("/prompts", handlers.HandleAdminListPrompts)
	adminGroup.PUT("/prompts/:day/judge", handlers.HandleAdminSetPromptJudge)
	adminGroup.GET("/stickers", handlers.HandleAdminListStickers)
	adminGroup.PUT("/prompts/:day/sticker", handlers.HandleAdminSetPromptSticker)
	adminGroup.DELETE("/prompts/:day/sticker", handlers.HandleAdminRemovePromptSticker)
	adminGroup.GET("/submissions", handlers.HandleAdminListSubmissions)
	adminGroup.GET("/reactions", handlers.HandleAdminReactionUsage)
	adminGroup.GET("/redos", handlers.HandleAdminListRedos)
	adminGroup.GET("/users/:id/days", handlers.HandleAdminPlayerDays)
	adminGroup.POST("/redos", handlers.HandleAdminGrantRedos)
	adminGroup.DELETE("/redos/:id", handlers.HandleAdminRevokeRedo)
	adminGroup.GET("/ai/settings", handlers.HandleAdminGetAISettings)
	adminGroup.PUT("/ai/settings", handlers.HandleAdminUpdateAISettings)
	adminGroup.GET("/ai/personalities", handlers.HandleAdminListAIPersonalities)
	adminGroup.POST("/ai/personalities", handlers.HandleAdminCreateAIPersonality)
	adminGroup.PUT("/ai/personalities/:id", handlers.HandleAdminUpdateAIPersonality)
	adminGroup.DELETE("/ai/personalities/:id", handlers.HandleAdminDeleteAIPersonality)
	adminGroup.POST("/ai/test", handlers.HandleAdminTestAI)
	adminGroup.GET("/ai/runs", handlers.HandleAdminListAIRuns)
	adminGroup.POST("/ai/runs/:id/apply", handlers.HandleAdminApplyAIRun)
	adminGroup.GET("/ai/reviews", handlers.HandleAdminListAIReviews)
	adminGroup.POST("/ai/reviews/:submissionId/rerun", handlers.HandleAdminRerunAIReview)
	adminGroup.POST("/ai/reviews/:submissionId/replies/draft", handlers.HandleAdminDraftAIReplies)
	adminGroup.POST("/ai/reviews/:submissionId/replies", handlers.HandleAdminPostAIReplies)
	adminGroup.DELETE("/ai/replies/:id", handlers.HandleAdminDeleteAIReply)
	adminGroup.GET("/ai/mentions", handlers.HandleAdminListAIMentions)
	adminGroup.PUT("/ai/mentions/:id/check", handlers.HandleAdminCheckAIMention)
	adminGroup.DELETE("/ai/mentions/:id/check", handlers.HandleAdminUncheckAIMention)
}
