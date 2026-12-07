package handlers

import (
	"drawer-service-backend/internal/context"
	"drawer-service-backend/internal/db/queries"
	"drawer-service-backend/internal/middleware"
	"drawer-service-backend/internal/notifications"
	"net/http"

	"github.com/gin-gonic/gin"
)

type NotificationSubscriptionRequest struct {
	Endpoint string `json:"endpoint"`
	Keys     struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
	// The app it's from: its notifications are the only ones it gets. "" is the Daily
	// Doodle, for pages from before apps said.
	App string `json:"app"`
}

// HandleGetVAPIDPublicKey serves the key browsers subscribe with, so it always
// pairs with the private key the server signs with
func HandleGetVAPIDPublicKey(c *gin.Context) {
	publicKey := context.GetCtx(c).Config.VAPIDPublicKey
	if publicKey == "" {
		c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": "Push notifications are not configured"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"publicKey": publicKey})
}

func HandleSubscribePush(c *gin.Context) {
	requester := middleware.GetUser(c)
	appCtx := context.GetCtx(c)
	ctx := c.Request.Context()

	var subReq NotificationSubscriptionRequest
	if err := c.ShouldBindJSON(&subReq); err != nil {
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "Invalid request"})
		return
	}

	if subReq.App == "" {
		subReq.App = notifications.AppDoodle
	}
	if !notifications.KnownApp(subReq.App) {
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "Unknown app"})
		return
	}

	err := queries.SubscribeUserToPushNotifications(appCtx.DB, ctx, queries.SubscribeUserToPushNotificationsParams{
		UserId:    requester.ID,
		Endpoint:  subReq.Endpoint,
		P256dhKey: subReq.Keys.P256dh,
		AuthKey:   subReq.Keys.Auth,
		App:       subReq.App,
	})

	if err != nil {
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "Unable to subscribe to push notifications"})
		return
	}
	c.Status(http.StatusNoContent)
}

type NotificationUnsubscriptionRequest struct {
	Endpoint string `json:"endpoint"`
}

func HandleUnsubscribePush(c *gin.Context) {
	requester := middleware.GetUser(c)
	appCtx := context.GetCtx(c)
	ctx := c.Request.Context()

	var req NotificationUnsubscriptionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "Invalid request body"})
		return
	}

	err := queries.UnsubscribeUserFromPushNotifications(appCtx.DB, ctx, queries.UnsubscribeUserFromPushNotificationsParams{
		UserId:   requester.ID,
		Endpoint: req.Endpoint,
	})

	if err != nil {
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "Unable to unsubscribe from push notifications"})
		return
	}
	c.Status(http.StatusNoContent)
}
