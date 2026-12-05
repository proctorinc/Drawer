package routes

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/gin-gonic/gin"
)

func newHostsRouter(t *testing.T) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "mini"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "mini", "favicon-32x32.png"), []byte("late edition"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "wish"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "wish", "favicon-32x32.png"), []byte("wishlist"), 0o644); err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	router.Use(siteHosts(dir))
	router.NoRoute(func(c *gin.Context) { c.String(http.StatusOK, "app") })
	return router
}

func TestSiteHosts(t *testing.T) {
	router := newHostsRouter(t)
	cases := []struct {
		host, path  string
		status      int
		location    string
		body        string
		contentType string
	}{
		{"crossword.mattyp.app", "/", http.StatusFound, "/mini", "", ""},
		{"crossword.mattyp.app", "/draw", http.StatusFound, "https://doodle.mattyp.app/draw", "", ""},
		{"crossword.mattyp.app", "/draw/profile/me?tab=1", http.StatusFound, "https://doodle.mattyp.app/draw/profile/me?tab=1", "", ""},
		{"crossword.mattyp.app", "/auth/login", http.StatusFound, "/mini", "", ""},
		{"crossword.mattyp.app", "/mini/archive", http.StatusOK, "", "app", ""},
		{"crossword.mattyp.app", "/drawer", http.StatusOK, "", "app", ""},
		{"crossword.mattyp.app", "/favicon.ico", http.StatusOK, "", "late edition", "image/png"},
		{"doodle.mattyp.app", "/mini", http.StatusFound, "https://crossword.mattyp.app/mini", "", ""},
		{"doodle.mattyp.app", "/mini/2026-11-29/standings", http.StatusFound, "https://crossword.mattyp.app/mini/2026-11-29/standings", "", ""},
		{"doodle.mattyp.app", "/mini/favicon.svg", http.StatusOK, "", "app", ""},
		{"doodle.mattyp.app", "/draw", http.StatusOK, "", "app", ""},
		{"doodle.mattyp.app", "/favicon.ico", http.StatusOK, "", "app", ""},
		{"drawer-abc.a.run.app", "/mini", http.StatusOK, "", "app", ""},
		{"wishlist.mattyp.app", "/", http.StatusFound, "/wish", "", ""},
		{"wishlist.mattyp.app", "/auth/login", http.StatusFound, "/wish", "", ""},
		{"wishlist.mattyp.app", "/wish/abc123", http.StatusOK, "", "app", ""},
		{"wishlist.mattyp.app", "/draw", http.StatusFound, "https://doodle.mattyp.app/draw", "", ""},
		{"wishlist.mattyp.app", "/mini", http.StatusFound, "https://crossword.mattyp.app/mini", "", ""},
		{"wishlist.mattyp.app", "/favicon.ico", http.StatusOK, "", "wishlist", "image/png"},
		{"crossword.mattyp.app", "/wish/abc123", http.StatusFound, "https://wishlist.mattyp.app/wish/abc123", "", ""},
		{"doodle.mattyp.app", "/wish", http.StatusFound, "https://wishlist.mattyp.app/wish", "", ""},
		{"doodle.mattyp.app", "/wish/favicon.svg", http.StatusOK, "", "app", ""},
	}
	for _, tc := range cases {
		req := httptest.NewRequest(http.MethodGet, tc.path, nil)
		req.Host = tc.host
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		if rec.Code != tc.status {
			t.Errorf("%s%s: status %d, want %d", tc.host, tc.path, rec.Code, tc.status)
			continue
		}
		if got := rec.Header().Get("Location"); got != tc.location {
			t.Errorf("%s%s: Location %q, want %q", tc.host, tc.path, got, tc.location)
		}
		if tc.body != "" && rec.Body.String() != tc.body {
			t.Errorf("%s%s: body %q, want %q", tc.host, tc.path, rec.Body.String(), tc.body)
		}
		if tc.contentType != "" && rec.Header().Get("Content-Type") != tc.contentType {
			t.Errorf("%s%s: Content-Type %q, want %q", tc.host, tc.path, rec.Header().Get("Content-Type"), tc.contentType)
		}
	}
}

// The pages under /draw, /auth and /mini still hand out the real files beneath them
func TestServeFrontendFilesUnderPages(t *testing.T) {
	gin.SetMode(gin.TestMode)
	dir := t.TempDir()
	files := map[string]string{
		"index.html":       "doodle page",
		"mini.html":        "late edition page",
		"mini/favicon.svg": "<svg/>",
		"wish.html":        "wishlist page",
	}
	for name, body := range files {
		if err := os.MkdirAll(filepath.Dir(filepath.Join(dir, name)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	router := gin.New()
	serveFrontend(router, dir)

	for p, want := range map[string]string{
		"/mini/favicon.svg": "<svg/>",
		"/mini/archive":     "late edition page",
		"/draw/trophies":    "doodle page",
		"/auth/login":       "doodle page",
		"/":                 "doodle page",
		"/wish/abc123":      "wishlist page",
	} {
		req := httptest.NewRequest(http.MethodGet, p, nil)
		req.Host = "doodle.mattyp.app"
		if p == "/mini/archive" {
			req.Host = "crossword.mattyp.app"
		}
		if p == "/wish/abc123" {
			req.Host = "wishlist.mattyp.app"
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK || rec.Body.String() != want {
			t.Errorf("%s: %d %q, want %q", p, rec.Code, rec.Body.String(), want)
		}
	}
}
