package handlers

import (
	"context"
	"drawer-service-backend/internal/config"
	requestContext "drawer-service-backend/internal/context"
	"drawer-service-backend/internal/crossword"
	"drawer-service-backend/internal/db/dbtest"
	"drawer-service-backend/internal/db/models"
	"drawer-service-backend/internal/middleware"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestCrosswordThroughTheAPI(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := dbtest.NewEventsDB(t)
	dbtest.Exec(t, repo, `INSERT INTO users (id, username, email, role) VALUES ('amy', 'amy', 'a@x', 'user')`)

	router := gin.New()
	router.Use(func(c *gin.Context) {
		c.Set(requestContext.AppContextKey, &requestContext.AppContext{DB: repo, Config: &config.Config{}})
		c.Set(middleware.UserContextKey, models.User{ID: c.GetHeader("X-As")})
	})
	router.GET("/crossword/today", HandleGetTodaysMini)
	router.GET("/crossword/archive", HandleGetMiniArchive)
	router.GET("/crossword/:nytDate", HandleGetMini)
	router.POST("/crossword/:nytDate/solve", HandleSaveMiniSolve)
	as := func(method, path string, body any) (int, map[string]any) {
		t.Helper()
		return requestAs(t, router, "amy", method, path, body)
	}

	if code, _ := as("GET", "/crossword/today", nil); code != http.StatusNotFound {
		t.Errorf("today before it's scraped: %d, want 404", code)
	}

	now := time.Now()
	today := crossword.NYTDateFor(now)
	yesterday := crossword.NYTDateFor(now.AddDate(0, 0, -1))
	tomorrow := crossword.NYTDateFor(now.AddDate(0, 0, 1))
	for _, date := range []string{yesterday, today, tomorrow} {
		err := crossword.Save(context.Background(), repo, crossword.Puzzle{
			NYTDate: date,
			Grid:    []string{"AB", "CD"},
			Clues: []crossword.Clue{
				{Direction: crossword.Down, Number: 2, Text: "2d"},
				{Direction: crossword.Across, Number: 3, Text: "3a"},
				{Direction: crossword.Down, Number: 1, Text: "1d"},
				{Direction: crossword.Across, Number: 1, Text: "1a"},
			},
		})
		if err != nil {
			t.Fatal(err)
		}
	}

	code, mini := as("GET", "/crossword/today", nil)
	if code != http.StatusOK || mini["nytDate"] != today || mini["solve"] != nil {
		t.Fatalf("today: %d %v", code, mini)
	}
	var order []string
	for _, c := range mini["clues"].([]any) {
		order = append(order, c.(map[string]any)["text"].(string))
	}
	if got := strings.Join(order, " "); got != "1a 3a 1d 2d" {
		t.Errorf("clue order %q, want across then down in number order", got)
	}
	second := mini["clues"].([]any)[1].(map[string]any)
	if second["row"] != 1.0 || second["col"] != 0.0 || second["length"] != 2.0 {
		t.Errorf("3 across: %v, want row 1 col 0 length 2", second)
	}

	if code, _ := as("GET", "/crossword/"+tomorrow, nil); code != http.StatusNotFound {
		t.Errorf("peeking at tomorrow's: %d, want 404", code)
	}
	if code, _ := as("GET", "/crossword/nope", nil); code != http.StatusBadRequest {
		t.Errorf("a bad date: %d, want 400", code)
	}
	if code, _ := as("POST", "/crossword/"+yesterday+"/solve", map[string]any{"seconds": 0}); code != http.StatusBadRequest {
		t.Errorf("a zero-second solve: %d, want 400", code)
	}
	if code, _ := as("POST", "/crossword/"+tomorrow+"/solve", map[string]any{"seconds": 30}); code != http.StatusNotFound {
		t.Errorf("solving tomorrow's: %d, want 404", code)
	}

	code, saved := as("POST", "/crossword/"+yesterday+"/solve", map[string]any{"seconds": 42, "assisted": true})
	if solve, _ := saved["solve"].(map[string]any); code != http.StatusOK || solve["seconds"] != 42.0 || solve["assisted"] != true {
		t.Fatalf("solve: %d %v", code, saved)
	}
	_, replay := as("POST", "/crossword/"+yesterday+"/solve", map[string]any{"seconds": 10})
	if replay["solve"].(map[string]any)["seconds"] != 42.0 {
		t.Errorf("a replay overwrote the first solve: %v", replay)
	}

	code, archive := as("GET", "/crossword/archive", nil)
	days := archive["days"].([]any)
	if code != http.StatusOK || archive["today"] != today || len(days) != 2 {
		t.Fatalf("archive: %d %v, want today's and yesterday's", code, archive)
	}
	first, last := days[0].(map[string]any), days[1].(map[string]any)
	if first["nytDate"] != today || first["solve"] != nil {
		t.Errorf("newest day: %v, want today's, unsolved", first)
	}
	if playDay, _ := crossword.PlayDayFor(yesterday); last["playDay"] != playDay || last["solve"] == nil {
		t.Errorf("yesterday's: %v, want play day %s and the solve", last, playDay)
	}
}
