package routes

import (
	"drawer-service-backend/internal/apps"
	"drawer-service-backend/internal/apps/crossword"
	"drawer-service-backend/internal/apps/doodle"
	"drawer-service-backend/internal/config"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

// Each app's server builds on its own (gin panics on a route registered twice), serves the
// core, and serves only its own app's routes
func TestEachAppServesAlone(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cfg := &config.Config{Env: "development", AllowedOrigins: []string{"http://localhost:3000"}}
	paths := func(spec string) map[string]bool {
		enabled, err := apps.Select(spec, doodle.App, crossword.App)
		if err != nil {
			t.Fatal(err)
		}
		got := map[string]bool{}
		for _, r := range InitRouter(cfg, nil, enabled).Routes() {
			got[r.Method+" "+r.Path] = true
		}
		return got
	}
	all, doodleOnly, crosswordOnly := paths(apps.All), paths("doodle"), paths("crossword")

	for _, core := range []string{"GET /api/v1/user/me", "POST /api/v1/cron/tick", "GET /api/v1/admin/dashboard"} {
		if !doodleOnly[core] || !crosswordOnly[core] {
			t.Errorf("%s should be on every app's server", core)
		}
	}
	for route := range all {
		isCrossword := strings.Contains(route, "/crossword")
		if isCrossword && doodleOnly[route] {
			t.Errorf("the doodle server serves %s", route)
		}
		if !doodleOnly[route] && !crosswordOnly[route] {
			t.Errorf("%s is on APP=all but neither app's server", route)
		}
	}
	if crosswordOnly["GET /api/v1/feed"] {
		t.Error("the crossword server serves the doodle feed")
	}
}
