package routes

import (
	"database/sql"
	"drawer-service-backend/internal/achievements"
	"drawer-service-backend/internal/apps"
	"drawer-service-backend/internal/config"
	"drawer-service-backend/internal/context"
	"drawer-service-backend/internal/db/models"
	"drawer-service-backend/internal/db/queries"
	"drawer-service-backend/internal/handlers"
	"drawer-service-backend/internal/middleware"
	"drawer-service-backend/internal/notifications"
	"fmt"
	"log"
	"strings"

	"github.com/gin-gonic/gin"
)

// InitRouter serves the shared core (sign-in, users and profiles, friends, push, the admin
// basics) and each of enabled's apps
func InitRouter(cfg *config.Config, repo *sql.DB, enabled []apps.App) *gin.Engine {
	router := gin.Default()
	router.Use(middleware.CorsMiddleware(cfg))
	router.Use(middleware.ContextMiddleware(cfg, repo))

	if cfg.Env == "production" {
		serveFrontend(router, "./frontend")
	}

	// API routes
	apiGroup := router.Group("/api/v1")
	{
		// Cloud Scheduler calls this so timed jobs run on time (see handlers/cron.handler.go)
		var cronJobs []handlers.CronJob
		for _, app := range enabled {
			if app.Tick != nil {
				cronJobs = append(cronJobs, app.Tick)
			}
		}
		apiGroup.POST("/cron/tick", handlers.CronTick(cronJobs...))

		clerkGroup := apiGroup.Group("/")
		if cfg.DevAuthBypass {
			log.Printf("DEV_AUTH_BYPASS is on: every request is signed in as %s, Clerk is skipped", cfg.DevAuthUserID)
			clerkGroup.Use(middleware.DevSession(cfg.DevAuthUserID))
		} else {
			clerkGroup.Use(middleware.ClerkSessionRequired())
		}

		// Signed in to Clerk, but may not have a Drawer profile yet
		clerkGroup.POST("/auth/register", handlers.HandleRegister)
		clerkGroup.POST("/auth/logout", handlers.HandleLogout)
		clerkGroup.POST("/auth/stop-impersonating", handlers.HandleStopImpersonating)

		// Authenticated routes
		authGroup := clerkGroup.Group("/")
		authGroup.Use(middleware.AuthRequired(repo))
		{
			// App-wide settings admins choose for everyone
			authGroup.GET("/settings", handlers.HandleGetAppSettings)

			userGroup := authGroup.Group("/user")

			userGroup.GET("/me", handlers.HandleGetMe)
			userGroup.GET("/profile", handlers.HandleGetUserProfile)
			userGroup.GET("/achievements", handlers.HandlerGetMyAchievements)
			userGroup.GET("/achievements/all", handlers.HandlerGetAchievementCatalog)
			userGroup.POST("/achievements/celebrated", handlers.HandlerMarkAchievementsCelebrated)
			userGroup.GET("/invitations", handlers.HandleGetInvitations)
			userGroup.PUT("/username", handlers.HandleUpdateUsername)
			userGroup.POST("/profile-pic",
				middleware.RewardUnlockRequired(repo, achievements.CUSTOM_PROFILE_PIC),
				handlers.HandleUpdateAvatarUrl)
			userGroup.GET("/avatars", handlers.HandleGetMyAvatars)
			userGroup.PUT("/avatars/:slot/wear",
				middleware.RewardUnlockRequired(repo, achievements.CUSTOM_PROFILE_PIC),
				handlers.HandleWearAvatar)
			// Not gated: going back to initials has to work even after the unlock is lost.
			// The handler checks the unlock only when switching to a drawn face.
			userGroup.PUT("/profile-pic/toggle", handlers.HandleToggleAvatarType)
			userGroup.PUT("/decoration", handlers.HandleUpdateDecoration)
			userGroup.PUT("/color", handlers.HandleUpdateColor)
			userGroup.PUT("/full-name", handlers.HandleUpdateFullName)
			userGroup.GET("/avatar-faces", handlers.HandleGetAvatarFaces)

			userGroup.GET("/levels", handlers.HandleGetUserLevels)
			userGroup.GET("/:id/profile", handlers.HandleGetUserByID)
			userGroup.GET("/:id/achievements", handlers.HandlerGetUserAchievements)
			userGroup.GET("/:id/trophies", handlers.HandleGetUserTrophies)
			userGroup.POST("/:id/invite", handlers.HandleInviteFriend)
			userGroup.POST("/:id/accept-invitation", handlers.HandleAcceptInvitation)
			userGroup.POST("/:id/deny-invitation", handlers.HandleDenyInvitation)
			userGroup.POST("/:id/poke", handlers.HandlePokeFriend)

			authGroup.GET("/notifications/vapid-public-key", handlers.HandleGetVAPIDPublicKey)
			authGroup.POST("/notifications/subscribe", handlers.HandleSubscribePush)
			authGroup.POST("/notifications/unsubscribe", handlers.HandleUnsubscribePush)

			authGroup.GET("/trophies", handlers.HandleGetTrophies)
			authGroup.GET("/announcements", handlers.HandleGetAnnouncements)
			authGroup.POST("/announcements/seen", handlers.HandleMarkAnnouncementsSeen)

			// Development-only debug endpoints for push notifications
			log.Printf("🔔 Current environment: %s", cfg.Env)
			if cfg.Env == "development" || true { // Temporarily force debug endpoints
				log.Println("🔔 Debug endpoints registered for development")
				authGroup.GET("/notifications/debug", func(c *gin.Context) {
					log.Println("🔔 Debug endpoint called")
					user := middleware.GetUser(c)

					log.Printf("🔔 User: %s (%s)", user.ID, user.Username)

					// Check VAPID keys
					vapidPublicSet := cfg.VAPIDPublicKey != ""
					vapidPrivateSet := cfg.VAPIDPrivateKey != ""
					log.Printf("🔔 VAPID keys - Public: %t, Private: %t", vapidPublicSet, vapidPrivateSet)

					// Get user's subscriptions
					log.Println("🔔 Getting subscriptions...")
					subscriptions, err := queries.GetUserPushSubscriptions(repo, c.Request.Context(), user.ID, "")
					if err != nil {
						log.Printf("🔔 Error getting subscriptions: %v", err)
						c.JSON(500, gin.H{"error": "Failed to get subscriptions: " + err.Error()})
						return
					}
					log.Printf("🔔 Found %d subscriptions", len(subscriptions))

					// Get user's friends
					log.Println("🔔 Getting friends...")
					friends, err := queries.GetUserFriends(repo, c.Request.Context(), user.ID)
					if err != nil {
						log.Printf("🔔 Error getting friends: %v", err)
						c.JSON(500, gin.H{"error": "Failed to get friends: " + err.Error()})
						return
					}
					log.Printf("🔔 Found %d friends", len(friends))

					response := gin.H{
						"vapid_public_set":   vapidPublicSet,
						"vapid_private_set":  vapidPrivateSet,
						"subscription_count": len(subscriptions),
						"friends_count":      len(friends),
						"user_id":            user.ID,
						"username":           user.Username,
					}

					log.Printf("🔔 Sending response: %+v", response)
					c.JSON(200, response)
				})

				authGroup.POST("/notifications/test", func(c *gin.Context) {
					user := middleware.GetUser(c)
					appCtx := context.GetCtx(c)

					data := models.NotificationData{
						Type:     models.NotificationTypeFriendSubmission,
						Title:    "Test Notification",
						Body:     "This is a test notification from the backend!",
						URL:      "/draw",
						UserID:   user.ID,
						Username: user.Username,
						Action:   "tested",
					}

					// Only fail when no device got it: one stale device shouldn't
					// hide that the others were notified
					delivered, err := notifications.DeliverToUser(repo, user.ID, data, appCtx.Config)
					if delivered == 0 && err != nil {
						c.JSON(500, gin.H{"error": "Failed to send notification: " + err.Error()})
						return
					}
					response := gin.H{"message": fmt.Sprintf("Test notification sent to %d device(s)", delivered), "delivered": delivered}
					if err != nil {
						response["failed"] = err.Error()
					}
					c.JSON(200, response)
				})
			}

			// Admin routes (require admin role)
			adminGroup := authGroup.Group("/admin")
			adminGroup.Use(middleware.AdminRequired(repo))
			{
				// Admin dashboard endpoints will be added here
				adminGroup.GET("/dashboard", handlers.HandleGetAdminDashboard)
				adminGroup.POST("/impersonate", handlers.HandleImpersonateUser)
				adminGroup.GET("/users/:id/avatars", handlers.HandleAdminGetUserAvatars)
				adminGroup.PUT("/users/:id/picture", handlers.HandleAdminSetUserPicture)
				adminGroup.GET("/users", handlers.HandleAdminListUsers)
				adminGroup.GET("/achievements", handlers.HandleAdminListAchievements)
				adminGroup.GET("/rewards", handlers.HandleAdminListRewards)
				adminGroup.GET("/progression", handlers.HandleAdminProgression)
				adminGroup.GET("/activity", handlers.HandleAdminActivityLog)
				adminGroup.PUT("/settings", handlers.HandleAdminUpdateAppSettings)
				adminGroup.GET("/announcements", handlers.HandleAdminListAnnouncements)
				adminGroup.POST("/announcements", handlers.HandleAdminCreateAnnouncement)
				adminGroup.PUT("/announcements/:id", handlers.HandleAdminUpdateAnnouncement)
				adminGroup.DELETE("/announcements/:id", handlers.HandleAdminDeleteAnnouncement)
				adminGroup.DELETE("/announcements/:id/views", handlers.HandleAdminResetAnnouncementViews)
				adminGroup.GET("/beta", handlers.HandleAdminBeta)
				adminGroup.POST("/beta/testers", handlers.HandleAdminAddBetaTester)
				adminGroup.DELETE("/beta/testers/:id", handlers.HandleAdminRemoveBetaTester)
			}

			// Each app's own endpoints, beside the core's
			for _, app := range enabled {
				app.Routes(apps.Routers{Authed: authGroup, Admin: adminGroup, Public: apiGroup, Cfg: cfg, DB: repo})
			}
		}
	}

	return router
}

// setFrontendCacheHeaders lets browsers keep Vite's hashed /assets/ files forever,
// since a new build gives them new names, but makes them check back for everything
// else (index.html above all) so a deploy shows up without a hard refresh.
func setFrontendCacheHeaders(c *gin.Context, requestedPath string) {
	if strings.HasPrefix(requestedPath, "/assets/") {
		c.Header("Cache-Control", "public, max-age=31536000, immutable")
		return
	}
	c.Header("Cache-Control", "no-cache")
}
