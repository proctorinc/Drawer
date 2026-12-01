package handlers

import (
	"database/sql"
	requestContext "drawer-service-backend/internal/context"
	"drawer-service-backend/internal/crossword"
	"drawer-service-backend/internal/middleware"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// maxSolveSeconds caps a reported solve time: past a day, the clock was left running.
// 0 is fine: revealing the whole puzzle the moment it starts finishes it in no time.
const maxSolveSeconds = 24 * 60 * 60

// todaysDay is the day of today's mini, on the server's day like the rest of the app.
func todaysDay() string {
	return crossword.DayFor(time.Now())
}

// HandleGetTodaysMini is today's mini.
func HandleGetTodaysMini(c *gin.Context) {
	respondWithMini(c, todaysDay(), "Today's mini isn't ready yet")
}

// HandleGetMini is one puzzle from the archive.
func HandleGetMini(c *gin.Context) {
	day, ok := playableDate(c)
	if !ok {
		return
	}
	respondWithMini(c, day, "No mini for that day")
}

func respondWithMini(c *gin.Context, day, missing string) {
	appCtx := requestContext.GetCtx(c)
	ctx := c.Request.Context()
	user := middleware.GetUser(c)

	puzzle, err := crossword.Get(ctx, appCtx.DB, day)
	if errors.Is(err, sql.ErrNoRows) {
		c.AbortWithStatusJSON(http.StatusNotFound, Error(missing))
		return
	}
	if err != nil {
		log.Printf("respondWithMini %s: %v", day, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load the mini"))
		return
	}
	solve, err := crossword.GetSolve(ctx, appCtx.DB, user.ID, day)
	if err != nil {
		log.Printf("respondWithMini %s: solve: %v", day, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load the mini"))
		return
	}
	view := crossword.NewView(puzzle, solve)
	view.Playable = crossword.Playable(day, todaysDay())
	c.JSON(http.StatusOK, view)
}

// HandleGetMiniArchive is every mini up to today's, newest first, with how the player did.
func HandleGetMiniArchive(c *gin.Context) {
	appCtx := requestContext.GetCtx(c)
	user := middleware.GetUser(c)

	ctx := c.Request.Context()
	today := todaysDay()
	// Days that were over before the player joined were never theirs to play
	from := today
	membership, err := crossword.GetMembership(ctx, appCtx.DB, user.ID)
	if err == nil && membership.JoinedAt != nil {
		from = crossword.DayFor(*membership.JoinedAt)
	}
	var days []crossword.ArchiveDay
	if err == nil {
		days, err = crossword.Archive(ctx, appCtx.DB, user.ID, today, from)
	}
	if err != nil {
		log.Printf("HandleGetMiniArchive: %v", err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load the archive"))
		return
	}
	c.JSON(http.StatusOK, gin.H{"today": today, "days": days})
}

// HandleSaveMiniSolve records the player finishing a mini. Only the first finish counts;
// the answer is the solve that stands.
func HandleSaveMiniSolve(c *gin.Context) {
	appCtx := requestContext.GetCtx(c)
	ctx := c.Request.Context()
	user := middleware.GetUser(c)

	day, ok := playableDate(c)
	if !ok {
		return
	}
	var body struct {
		Seconds int   `json:"seconds"`
		Checks  []int `json:"checks"`
		// When each square's answer went in; left out by clients that didn't keep it
		CellTimes []*int `json:"cellTimes"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.Seconds < 0 || body.Seconds > maxSolveSeconds {
		c.AbortWithStatusJSON(http.StatusBadRequest, Error("That solve time doesn't look right"))
		return
	}
	if !crossword.Playable(day, todaysDay()) {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "This mini's over: only today's and yesterday's can be played", "closed": true})
		return
	}
	if !validChecks(body.Checks, body.Seconds) {
		c.AbortWithStatusJSON(http.StatusBadRequest, Error("Those puzzle checks don't look right"))
		return
	}
	puzzle, err := crossword.Get(ctx, appCtx.DB, day)
	if errors.Is(err, sql.ErrNoRows) {
		c.AbortWithStatusJSON(http.StatusNotFound, Error("No mini for that day"))
		return
	} else if err != nil {
		log.Printf("HandleSaveMiniSolve %s: %v", day, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't save your solve"))
		return
	}
	if body.CellTimes != nil && !validCellTimes(puzzle, body.CellTimes, body.Seconds) {
		c.AbortWithStatusJSON(http.StatusBadRequest, Error("Those square times don't look right"))
		return
	}

	err = crossword.SaveSolve(ctx, appCtx.DB, user.ID, day, body.Seconds, body.Checks, body.CellTimes)
	var solve *crossword.Solve
	if err == nil {
		solve, err = crossword.GetSolve(ctx, appCtx.DB, user.ID, day)
	}
	if err != nil {
		log.Printf("HandleSaveMiniSolve %s: %v", day, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't save your solve"))
		return
	}
	c.JSON(http.StatusOK, gin.H{"solve": solve})
}

// validCellTimes is whether a solve's square times fit its puzzle: one per cell, a time
// for every white square and none for a black one, each while the clock was running.
func validCellTimes(puzzle crossword.Puzzle, times []*int, seconds int) bool {
	cells := strings.Join(puzzle.Grid, "")
	if len(times) != len(cells) {
		return false
	}
	for cell, at := range times {
		if (at == nil) != (cells[cell] == crossword.Black) {
			return false
		}
		if at != nil && (*at < 0 || *at > seconds) {
			return false
		}
	}
	return true
}

// HandleGetMiniHeatmap is how long everyone who's solved a puzzle took to get each of its
// squares. Like the standings, it's only for players who've finished it themselves.
func HandleGetMiniHeatmap(c *gin.Context) {
	appCtx := requestContext.GetCtx(c)
	ctx := c.Request.Context()
	day, ok := playableDate(c)
	if !ok {
		return
	}
	solve, err := crossword.GetSolve(ctx, appCtx.DB, middleware.GetUser(c).ID, day)
	if err == nil && solve == nil {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "Finish this mini to see where everyone got stuck", "locked": true})
		return
	}
	var puzzle crossword.Puzzle
	if err == nil {
		puzzle, err = crossword.Get(ctx, appCtx.DB, day)
	}
	var heatmap crossword.Heatmap
	if err == nil {
		heatmap, err = crossword.GetHeatmap(ctx, appCtx.DB, day, puzzle.Width()*puzzle.Height())
	}
	if err != nil {
		log.Printf("HandleGetMiniHeatmap %s: %v", day, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, Error("Couldn't load the heatmap"))
		return
	}
	c.JSON(http.StatusOK, heatmap)
}

// validChecks is whether a solve's checks fit it: at most crossword.MaxChecks, in order,
// each while the clock was running.
func validChecks(checks []int, seconds int) bool {
	if len(checks) > crossword.MaxChecks {
		return false
	}
	for i, at := range checks {
		if at < 0 || at > seconds || (i > 0 && at < checks[i-1]) {
			return false
		}
	}
	return true
}

// playableDate reads the :day param, answering 400 for a bad date and 404 for one
// after today's mini, so nobody can play ahead.
func playableDate(c *gin.Context) (string, bool) {
	day := c.Param("day")
	if _, err := time.Parse(time.DateOnly, day); err != nil {
		c.AbortWithStatusJSON(http.StatusBadRequest, Error("That's not a date"))
		return "", false
	}
	if day > todaysDay() {
		c.AbortWithStatusJSON(http.StatusNotFound, Error("No mini for that day yet"))
		return "", false
	}
	return day, true
}
