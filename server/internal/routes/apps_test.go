package routes

import (
	"drawer-service-backend/internal/apps"
	"drawer-service-backend/internal/apps/crossword"
	"drawer-service-backend/internal/apps/doodle"
	"drawer-service-backend/internal/apps/wishlist"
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
	available := []apps.App{doodle.App, crossword.App, wishlist.App}
	paths := func(spec string) map[string]bool {
		enabled, err := apps.Select(spec, available...)
		if err != nil {
			t.Fatal(err)
		}
		got := map[string]bool{}
		for _, r := range InitRouter(cfg, nil, enabled).Routes() {
			got[r.Method+" "+r.Path] = true
		}
		return got
	}
	all := paths(apps.All)
	alone := map[string]map[string]bool{}
	for _, app := range available {
		alone[app.Name] = paths(app.Name)
	}

	for _, core := range []string{"GET /api/v1/user/me", "POST /api/v1/cron/tick", "GET /api/v1/admin/dashboard"} {
		for name, routes := range alone {
			if !routes[core] {
				t.Errorf("%s should be on the %s server too", core, name)
			}
		}
	}
	// Routes under an app's own prefix are on its server alone
	prefixes := map[string]string{"crossword": "/api/v1/crossword", "wishlist": "/api/v1/wishlist"}
	for route := range all {
		served := false
		for name, routes := range alone {
			if !routes[route] {
				continue
			}
			served = true
			for owner, prefix := range prefixes {
				if owner != name && strings.Contains(route, prefix) {
					t.Errorf("the %s server serves %s", name, route)
				}
			}
		}
		if !served {
			t.Errorf("%s is on APP=all but no app's server", route)
		}
	}
	if alone["crossword"]["GET /api/v1/feed"] || alone["wishlist"]["GET /api/v1/feed"] {
		t.Error("another app's server serves the doodle feed")
	}
	if !alone["wishlist"]["POST /api/v1/wishlist/lists"] {
		t.Error("the wishlist server can't make lists")
	}
}
