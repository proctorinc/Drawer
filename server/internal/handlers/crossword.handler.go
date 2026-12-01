package handlers

import (
	"database/sql"
	requestContext "drawer-service-backend/internal/context"
	"drawer-service-backend/internal/crossword"
	"drawer-service-backend/internal/middleware"
	"errors"
	"log"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
)

// maxSolveSeconds caps a reported solve time: past a day, the clock was left running.
// 0 is fine: revealing the whole puzzle the moment it starts finishes it in no time.
const maxSolveSeconds = 24 * 60 * 60

// todaysNYTDate is the NYT date of today's mini, on the server's day like the rest of the app.
func todaysNYTDate() string {
	return crossword.NYTDateFor(time.Now())
}

// HandleGetTodaysMini is today's mini: the NYT Mini from crossword.LagDays ago.
func HandleGetTodaysMini(c *gin.Context) {
	respondWithMini(c, todaysNYTDate(), "Today's mini isn't ready yet")
}

// HandleGetMini is one puzzle from the archive.
func HandleGetMini(c *gin.Context) {
	nytDate, ok := playableDate(c)
	if !ok {
		return
	}
	respondWithMini(c, nytDate, "No mini for that day")
}

func respondWithMini(c *gin.Context, nytDate, missing string) {
	appCtx := requestContext.GetCtx(c)
	ctx := c.Request.Context()
	user := middleware.GetUser(c)

	puzzle, err := crossword.Get(ctx, appCtx.DB, nytDate)
	if errors.Is(err, sql.ErrNoRows) {
		c.AbortWithStatusJSON(http.StatusNotFound, Error(missing))
		return
	}
	if err != nil {
		log.Printf("respondWithMini %s: %v", nytDate, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load the mini"))
		return
	}
	solve, err := crossword.GetSolve(ctx, appCtx.DB, user.ID, nytDate)
	if err != nil {
		log.Printf("respondWithMini %s: solve: %v", nytDate, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load the mini"))
		return
	}
	view, err := crossword.NewView(puzzle, solve)
	if err != nil {
		log.Printf("respondWithMini %s: view: %v", nytDate, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load the mini"))
		return
	}
	c.JSON(http.StatusOK, view)
}

// HandleGetMiniArchive is every mini up to today's, newest first, with how the player did.
func HandleGetMiniArchive(c *gin.Context) {
	appCtx := requestContext.GetCtx(c)
	user := middleware.GetUser(c)

	today := todaysNYTDate()
	days, err := crossword.Archive(c.Request.Context(), appCtx.DB, user.ID, today)
	var views []crossword.DayView
	if err == nil {
		views, err = crossword.NewDayViews(days)
	}
	if err != nil {
		log.Printf("HandleGetMiniArchive: %v", err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load the archive"))
		return
	}
	c.JSON(http.StatusOK, gin.H{"today": today, "days": views})
}

// HandleSaveMiniSolve records the player finishing a mini. Only the first finish counts;
// the answer is the solve that stands.
func HandleSaveMiniSolve(c *gin.Context) {
	appCtx := requestContext.GetCtx(c)
	ctx := c.Request.Context()
	user := middleware.GetUser(c)

	nytDate, ok := playableDate(c)
	if !ok {
		return
	}
	var body struct {
		Seconds  int  `json:"seconds"`
		Assisted bool `json:"assisted"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.Seconds < 0 || body.Seconds > maxSolveSeconds {
		c.AbortWithStatusJSON(http.StatusBadRequest, Error("That solve time doesn't look right"))
		return
	}
	if _, err := crossword.Get(ctx, appCtx.DB, nytDate); errors.Is(err, sql.ErrNoRows) {
		c.AbortWithStatusJSON(http.StatusNotFound, Error("No mini for that day"))
		return
	} else if err != nil {
		log.Printf("HandleSaveMiniSolve %s: %v", nytDate, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't save your solve"))
		return
	}

	err := crossword.SaveSolve(ctx, appCtx.DB, user.ID, nytDate, body.Seconds, body.Assisted)
	var solve *crossword.Solve
	if err == nil {
		solve, err = crossword.GetSolve(ctx, appCtx.DB, user.ID, nytDate)
	}
	if err != nil {
		log.Printf("HandleSaveMiniSolve %s: %v", nytDate, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't save your solve"))
		return
	}
	c.JSON(http.StatusOK, gin.H{"solve": solve})
}

// playableDate reads the :nytDate param, answering 400 for a bad date and 404 for one
// after today's mini, so nobody can play ahead.
func playableDate(c *gin.Context) (string, bool) {
	nytDate := c.Param("nytDate")
	if _, err := time.Parse(time.DateOnly, nytDate); err != nil {
		c.AbortWithStatusJSON(http.StatusBadRequest, Error("That's not a date"))
		return "", false
	}
	if nytDate > todaysNYTDate() {
		c.AbortWithStatusJSON(http.StatusNotFound, Error("No mini for that day yet"))
		return "", false
	}
	return nytDate, true
}
