package handlers

import (
	"context"
	"database/sql"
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

	router := newCrosswordRouter(repo)
	as := func(method, path string, body any) (int, map[string]any) {
		t.Helper()
		return requestAs(t, router, "amy", method, path, body)
	}
	if code, _ := as("POST", "/crossword/join", nil); code != http.StatusOK {
		t.Fatalf("join: %d", code)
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
	if code, _ := as("POST", "/crossword/"+yesterday+"/solve", map[string]any{"seconds": -1}); code != http.StatusBadRequest {
		t.Errorf("a negative solve time: %d, want 400", code)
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
	if players, _ := first["players"].([]any); first["nytDate"] != today || first["solve"] != nil || players == nil || len(players) != 0 {
		t.Errorf("newest day: %v, want today's, unsolved, with no players", first)
	}
	if playDay, _ := crossword.PlayDayFor(yesterday); last["playDay"] != playDay || last["solve"] == nil {
		t.Errorf("yesterday's: %v, want play day %s and the solve", last, playDay)
	}
}

// newCrosswordRouter routes the crossword API as routes.go does, signed in as the X-As header.
func newCrosswordRouter(repo *sql.DB) *gin.Engine {
	router := gin.New()
	router.Use(func(c *gin.Context) {
		c.Set(requestContext.AppContextKey, &requestContext.AppContext{DB: repo, Config: &config.Config{}})
		c.Set(middleware.UserContextKey, models.User{ID: c.GetHeader("X-As")})
	})
	group := router.Group("/crossword")
	group.GET("/me", HandleGetMiniMembership)
	group.POST("/join", HandleJoinMini)
	group.GET("/friends", HandleGetMiniFriends)
	players := group.Group("", MiniJoinRequired)
	players.GET("/today", HandleGetTodaysMini)
	players.GET("/archive", HandleGetMiniArchive)
	players.GET("/:nytDate", HandleGetMini)
	players.GET("/:nytDate/times", HandleGetMiniTimes)
	players.POST("/:nytDate/solve", HandleSaveMiniSolve)
	return router
}

func TestCrosswordWithFriends(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := dbtest.NewEventsDB(t)
	router := newCrosswordRouter(repo)
	as := func(method, path string, body any) (int, map[string]any) {
		t.Helper()
		return requestAs(t, router, "amy", method, path, body)
	}
	usernames := func(list any) string {
		t.Helper()
		var names []string
		for _, entry := range list.([]any) {
			fields := entry.(map[string]any)
			if user, ok := fields["user"].(map[string]any); ok {
				fields = user
			}
			names = append(names, fields["username"].(string))
		}
		return strings.Join(names, " ")
	}

	now := time.Now()
	today := crossword.NYTDateFor(now)
	yesterday := crossword.NYTDateFor(now.AddDate(0, 0, -1))
	tomorrow := crossword.NYTDateFor(now.AddDate(0, 0, 1))
	for _, date := range []string{yesterday, today} {
		if err := crossword.Save(context.Background(), repo, crossword.Puzzle{NYTDate: date, Grid: []string{"AB", "CD"}}); err != nil {
			t.Fatal(err)
		}
	}
	// bo, cy, di and hal are amy's friends who've joined. ed is a friend who hasn't, fay
	// joined but isn't a friend, and gus joined but only has a pending invite.
	dbtest.Exec(t, repo, `
		INSERT INTO users (id, username, email) VALUES
			('amy', 'amy', 'amy@x'), ('bo', 'bo', 'bo@x'), ('cy', 'cy', 'cy@x'), ('di', 'di', 'di@x'),
			('ed', 'ed', 'ed@x'), ('fay', 'fay', 'fay@x'), ('gus', 'gus', 'gus@x'), ('hal', 'hal', 'hal@x');
		INSERT INTO friendships (user1, user2, inviter_id, state) VALUES
			('amy', 'bo', 'amy', 'accepted'), ('cy', 'amy', 'cy', 'accepted'), ('amy', 'di', 'amy', 'accepted'),
			('amy', 'ed', 'amy', 'accepted'), ('amy', 'hal', 'amy', 'accepted'), ('amy', 'gus', 'gus', 'pending');
		INSERT INTO crossword_players (user_id) VALUES ('bo'), ('cy'), ('di'), ('fay'), ('gus'), ('hal');
		INSERT INTO crossword_solves (user_id, nyt_date, seconds, assisted, solved_at) VALUES
			('di', '`+today+`', 50, 0, '2026-01-01 09:00:00'),
			('bo', '`+today+`', 50, 0, '2026-01-01 08:00:00'),
			('cy', '`+today+`', 20, 1, '2026-01-01 08:00:00'),
			('ed', '`+today+`', 10, 0, '2026-01-01 08:00:00'),
			('fay', '`+today+`', 10, 0, '2026-01-01 08:00:00'),
			('gus', '`+today+`', 10, 0, '2026-01-01 08:00:00'),
			('bo', '`+yesterday+`', 70, 0, '2026-01-01 08:00:00'),
			('ed', '`+yesterday+`', 10, 0, '2026-01-01 08:00:00')`)

	// Before joining: the membership and who's in, but no puzzles
	if code, me := as("GET", "/crossword/me", nil); code != http.StatusOK || me["joined"] != false || me["joinedAt"] != nil {
		t.Errorf("me before joining: %d %v", code, me)
	}
	code, friends := as("GET", "/crossword/friends", nil)
	if got := usernames(friends["friends"]); code != http.StatusOK || got != "bo cy di hal" {
		t.Errorf("friends: %d %q, want the joined friends by username", code, got)
	}
	for _, req := range [][2]string{
		{"GET", "/crossword/today"}, {"GET", "/crossword/archive"}, {"GET", "/crossword/" + today},
		{"GET", "/crossword/" + today + "/times"}, {"POST", "/crossword/" + today + "/solve"},
	} {
		code, body := as(req[0], req[1], map[string]any{"seconds": 30})
		if code != http.StatusForbidden || body["notJoined"] != true {
			t.Errorf("%s %s before joining: %d %v, want 403 notJoined", req[0], req[1], code, body)
		}
	}

	for range 2 {
		if code, me := as("POST", "/crossword/join", nil); code != http.StatusOK || me["joined"] != true || me["joinedAt"] == nil {
			t.Fatalf("join: %d %v", code, me)
		}
	}
	if _, me := as("GET", "/crossword/me", nil); me["joined"] != true {
		t.Errorf("me after joining: %v", me)
	}

	code, times := as("GET", "/crossword/"+today+"/times", nil)
	if code != http.StatusOK || times["nytDate"] != today {
		t.Fatalf("times: %d %v", code, times)
	}
	if got := usernames(times["times"]); got != "bo di cy" {
		t.Errorf("times %q, want no-help first, then fastest, then earliest", got)
	}
	if got := usernames(times["waiting"]); got != "amy hal" {
		t.Errorf("waiting %q, want amy and hal", got)
	}
	first := times["times"].([]any)[0].(map[string]any)
	if first["seconds"] != 50.0 || first["assisted"] != false || first["solvedAt"] == nil || first["user"].(map[string]any)["email"] != nil {
		t.Errorf("a time: %v, want seconds, assisted, solvedAt and a user without an email", first)
	}

	as("POST", "/crossword/"+today+"/solve", map[string]any{"seconds": 60})
	_, times = as("GET", "/crossword/"+today+"/times", nil)
	if got := usernames(times["times"]); got != "bo di amy cy" {
		t.Errorf("times after amy's solve %q", got)
	}
	if got := usernames(times["waiting"]); got != "hal" {
		t.Errorf("waiting after amy's solve %q", got)
	}
	if code, _ := as("GET", "/crossword/nope/times", nil); code != http.StatusBadRequest {
		t.Errorf("times for a bad date: %d, want 400", code)
	}
	if code, _ := as("GET", "/crossword/"+tomorrow+"/times", nil); code != http.StatusNotFound {
		t.Errorf("times for tomorrow's: %d, want 404", code)
	}

	_, archive := as("GET", "/crossword/archive", nil)
	days := archive["days"].([]any)
	if got := usernames(days[0].(map[string]any)["players"]); got != "bo di amy cy" {
		t.Errorf("today's archive players %q", got)
	}
	if got := usernames(days[1].(map[string]any)["players"]); got != "bo" {
		t.Errorf("yesterday's archive players %q, want bo alone", got)
	}
}
