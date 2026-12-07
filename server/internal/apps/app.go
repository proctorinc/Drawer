// Package apps describes the products this service hosts (the Daily Doodle, Late Edition)
// and picks which of them a running server serves.
//
// Each app brings its own API routes, in-process tickers and cron jobs. Everything else
// (sign-in, users and profiles, friends, push subscriptions, the admin basics) is the shared
// core in package routes, which every server runs whichever apps it serves. The APP env var
// chooses the apps, so one build can run as the whole service or as one app's service.
package apps

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/config"
	"fmt"
	"strings"

	"github.com/gin-gonic/gin"
)

// All is the APP value for every app at once: the default, and what development runs
const All = "all"

// Routers are the groups an app adds its endpoints to
type Routers struct {
	// Authed is /api/v1, for signed-in players
	Authed *gin.RouterGroup
	// Admin is /api/v1/admin, for admins only
	Admin *gin.RouterGroup
	// Public is /api/v1 with no sign-in, for what a browser loads on its own (pictures)
	Public *gin.RouterGroup
	Cfg   *config.Config
	DB    *sql.DB
}

// App is one product the service hosts
type App struct {
	// Name is how APP refers to it
	Name string
	// Routes adds the app's endpoints
	Routes func(r Routers)
	// Start launches the app's in-process tickers, if it has any
	Start func(cfg *config.Config, db *sql.DB)
	// Tick runs the app's timed jobs once, for Cloud Scheduler's /cron/tick, if it has any
	Tick func(ctx context.Context, cfg *config.Config, db *sql.DB) error
}

// Select picks the apps a comma-separated APP value names, in the order given in available.
// An empty value or "all" is every app; a name that isn't one is an error, so a typo in a
// deploy fails at startup instead of serving nothing.
func Select(spec string, available ...App) ([]App, error) {
	spec = strings.TrimSpace(spec)
	if spec == "" || spec == All {
		return available, nil
	}
	wanted := map[string]bool{}
	for name := range strings.SplitSeq(spec, ",") {
		if name = strings.TrimSpace(name); name != "" {
			wanted[name] = true
		}
	}
	var picked []App
	for _, app := range available {
		if wanted[app.Name] {
			picked = append(picked, app)
			delete(wanted, app.Name)
		}
	}
	if len(wanted) > 0 {
		var unknown, known []string
		for name := range wanted {
			unknown = append(unknown, name)
		}
		for _, app := range available {
			known = append(known, app.Name)
		}
		return nil, fmt.Errorf("APP=%q: no app named %s (apps: %s, or %s)",
			spec, strings.Join(unknown, ", "), strings.Join(known, ", "), All)
	}
	if len(picked) == 0 {
		return nil, fmt.Errorf("APP=%q names no app", spec)
	}
	return picked, nil
}

// Names lists the apps' names, for logs
func Names(list []App) string {
	names := make([]string, len(list))
	for i, app := range list {
		names[i] = app.Name
	}
	return strings.Join(names, ", ")
}
