package routes

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
)

// The one service answers at two addresses: doodle.mattyp.app (the Daily Doodle) and
// crossword.mattyp.app (Late Edition, the mini crossword). Hosts are told apart by their
// first label, so any other address (the run.app URL, localhost) is left alone.
const (
	doodleHostPrefix    = "doodle."
	crosswordHostPrefix = "crossword."
)

// The icons and manifest browsers fetch from the site root on their own (the tab, the home
// screen, push notifications), and Late Edition's stand-ins for them under /mini
var crosswordRootIcons = map[string]string{
	"/favicon.ico":                      "mini/favicon-32x32.png",
	"/favicon.svg":                      "mini/favicon.svg",
	"/favicon-16x16.png":                "mini/favicon-32x32.png",
	"/favicon-32x32.png":                "mini/favicon-32x32.png",
	"/apple-touch-icon.png":             "mini/apple-touch-icon.png",
	"/apple-touch-icon-precomposed.png": "mini/apple-touch-icon.png",
	"/android-chrome-192x192.png":       "mini/icon-192.png",
	"/android-chrome-512x512.png":       "mini/icon-512.png",
	"/logo.png":                         "mini/icon-192.png",
	"/manifest.json":                    "mini/manifest.json",
	"/site.webmanifest":                 "mini/manifest.json",
}

// underPath reports whether p is prefix itself or a path below it (/mini, /mini/archive,
// but not /minis)
func underPath(p, prefix string) bool {
	return p == prefix || strings.HasPrefix(p, prefix+"/")
}

// isPage is true for app pages, false for files (/mini/favicon.svg), so assets still load
// from whichever host asks for them
func isPage(p string) bool {
	return !strings.Contains(path.Base(p), ".")
}

// siteHosts keeps each app at its own address: Late Edition's pages on crossword., the
// Daily Doodle's on doodle., each with its own tab icon and home-screen icon
func siteHosts(frontendDir string) gin.HandlerFunc {
	return func(c *gin.Context) {
		host := c.Request.Host
		p := c.Request.URL.Path

		switch {
		case strings.HasPrefix(host, crosswordHostPrefix):
			switch {
			case p == "/":
				c.Redirect(http.StatusFound, "/mini")
			// Late Edition signs in on its own pages, so the doodle app's sign-in has
			// nothing to do here
			case underPath(p, "/auth") && isPage(p):
				c.Redirect(http.StatusFound, "/mini")
			case underPath(p, "/draw") && isPage(p):
				c.Redirect(http.StatusFound, otherHost(c, crosswordHostPrefix, doodleHostPrefix))
			default:
				if icon, ok := crosswordRootIcons[p]; ok {
					setFrontendCacheHeaders(c, p)
					c.File(filepath.Join(frontendDir, icon))
					c.Abort()
					return
				}
				c.Next()
				return
			}
			c.Abort()

		case strings.HasPrefix(host, doodleHostPrefix):
			if underPath(p, "/mini") && isPage(p) {
				c.Redirect(http.StatusFound, otherHost(c, doodleHostPrefix, crosswordHostPrefix))
				c.Abort()
				return
			}
			c.Next()

		default:
			c.Next()
		}
	}
}

// otherHost is this request's URL (path and query) at the sibling address
func otherHost(c *gin.Context, from, to string) string {
	u := *c.Request.URL
	u.Scheme = "https"
	u.Host = to + strings.TrimPrefix(c.Request.Host, from)
	return u.String()
}

// serveFrontend serves the built app from frontendDir (the Vite dist): its files, index.html
// for the Daily Doodle's pages and mini.html for Late Edition's
func serveFrontend(router *gin.Engine, frontendDir string) {
	// crossword.mattyp.app is Late Edition's own address (the same service as the doodle app)
	router.Use(siteHosts(frontendDir))
	// A file from the build, if the path names one
	serveFile := func(c *gin.Context) bool {
		requestedPath := c.Request.URL.Path
		staticFilePath := filepath.Join(frontendDir, requestedPath)
		if info, err := os.Stat(staticFilePath); err == nil && !info.IsDir() {
			setFrontendCacheHeaders(c, requestedPath)
			c.File(staticFilePath)
			return true
		}
		return false
	}
	router.NoRoute(func(c *gin.Context) {
		if serveFile(c) {
			return
		}
		// The site root (index.html via the file server)
		if c.Request.URL.Path == "/" {
			setFrontendCacheHeaders(c, "/index.html")
			c.File(filepath.Join(frontendDir, "index.html"))
			return
		}
		// If the request path doesn't match any route and isn't a static file, return a 404
		c.Status(http.StatusNotFound)
	})
	// An app's page, unless the path is one of the files under it (/mini/favicon.svg)
	page := func(html string) gin.HandlerFunc {
		return func(c *gin.Context) {
			if serveFile(c) {
				return
			}
			setFrontendCacheHeaders(c, "/"+html)
			c.File(filepath.Join(frontendDir, html))
		}
	}
	router.Group("/draw").GET("/*filepath", page("index.html"))
	router.Group("/auth").GET("/*filepath", page("index.html"))
	// Late Edition, the mini crossword, has its own page: its name, icon and manifest
	// before any script runs, and in link previews
	router.Group("/mini").GET("/*filepath", page("mini.html"))
}
