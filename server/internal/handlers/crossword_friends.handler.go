package handlers

import (
	requestContext "drawer-service-backend/internal/context"
	"drawer-service-backend/internal/crossword"
	"drawer-service-backend/internal/middleware"
	"log"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
)

// MiniJoinRequired lets only players who have joined Late Edition through.
func MiniJoinRequired(c *gin.Context) {
	appCtx := requestContext.GetCtx(c)
	membership, err := crossword.GetMembership(c.Request.Context(), appCtx.DB, middleware.GetUser(c).ID)
	if err != nil {
		log.Printf("MiniJoinRequired: %v", err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load Late Edition"))
		return
	}
	if !membership.Joined {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "Join Late Edition to play", "notJoined": true})
		return
	}
	c.Set(miniMembershipKey, membership)
	c.Next()
}

// miniMembershipKey is where MiniJoinRequired leaves the membership it loaded, so handlers
// behind it needn't ask the database again
const miniMembershipKey = "miniMembership"

// miniMembership is the player's membership: the one MiniJoinRequired loaded, or fresh.
func miniMembership(c *gin.Context) (crossword.Membership, error) {
	if m, ok := c.Get(miniMembershipKey); ok {
		return m.(crossword.Membership), nil
	}
	return crossword.GetMembership(c.Request.Context(), requestContext.GetCtx(c).DB, middleware.GetUser(c).ID)
}

// HandleGetMiniMembership is whether the player has joined Late Edition.
func HandleGetMiniMembership(c *gin.Context) {
	respondWithMembership(c, "HandleGetMiniMembership")
}

// HandleJoinMini signs the player up for Late Edition; joining twice is harmless.
func HandleJoinMini(c *gin.Context) {
	appCtx := requestContext.GetCtx(c)
	if err := crossword.Join(c.Request.Context(), appCtx.DB, middleware.GetUser(c).ID); err != nil {
		log.Printf("HandleJoinMini: %v", err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't join Late Edition"))
		return
	}
	respondWithMembership(c, "HandleJoinMini")
}

func respondWithMembership(c *gin.Context, caller string) {
	appCtx := requestContext.GetCtx(c)
	membership, err := crossword.GetMembership(c.Request.Context(), appCtx.DB, middleware.GetUser(c).ID)
	if err != nil {
		log.Printf("%s: %v", caller, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load Late Edition"))
		return
	}
	c.JSON(http.StatusOK, membership)
}

// HandleGetMiniFriends is the player's friends who have joined Late Edition. It answers
// before the player joins too, so the join screen can show who's in.
func HandleGetMiniFriends(c *gin.Context) {
	appCtx := requestContext.GetCtx(c)
	friends, err := crossword.JoinedFriends(c.Request.Context(), appCtx.DB, middleware.GetUser(c).ID)
	if err != nil {
		log.Printf("HandleGetMiniFriends: %v", err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load your friends"))
		return
	}
	c.JSON(http.StatusOK, gin.H{"friends": friends})
}

// HandleGetMiniTimes is who among the player and their joined friends has finished a
// puzzle, best first, and who hasn't yet. Polled for today's live leaderboard.
func HandleGetMiniTimes(c *gin.Context) {
	appCtx := requestContext.GetCtx(c)
	day, ok := playableDate(c)
	if !ok {
		return
	}
	times, err := crossword.GetTimes(c.Request.Context(), appCtx.DB, middleware.GetUser(c).ID, day, todaysDay())
	if err != nil {
		log.Printf("HandleGetMiniTimes %s: %v", day, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load the times"))
		return
	}
	c.JSON(http.StatusOK, times)
}

// HandleGetMiniStats is how the player's done: finishes, clean solves, streaks, best and
// average times, and their 1st, 2nd and 3rd places among joined friends.
func HandleGetMiniStats(c *gin.Context) {
	appCtx := requestContext.GetCtx(c)
	stats, err := crossword.GetStats(c.Request.Context(), appCtx.DB, middleware.GetUser(c).ID, todaysDay())
	if err != nil {
		log.Printf("HandleGetMiniStats: %v", err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load your stats"))
		return
	}
	c.JSON(http.StatusOK, stats)
}

// HandleAdminGetMiniHealth lists anything wrong with the minis that an admin should fix
// (see crossword.CheckHealth); an empty list when all's well.
func HandleAdminGetMiniHealth(c *gin.Context) {
	appCtx := requestContext.GetCtx(c)
	problems, err := crossword.CheckHealth(c.Request.Context(), appCtx.DB, time.Now(), appCtx.Config.CrosswordSync)
	if err != nil {
		log.Printf("HandleAdminGetMiniHealth: %v", err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't check the minis"))
		return
	}
	if problems == nil {
		problems = []string{}
	}
	c.JSON(http.StatusOK, gin.H{"problems": problems})
}
