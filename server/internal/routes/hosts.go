package routes

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
)

// The one service answers at several addresses: doodle.mattyp.app (the Daily Doodle) and
// each other app's own (crossword.mattyp.app for Late Edition, wishlist.mattyp.app for
// Wishlist). Hosts are told apart by their first label, so any other address (the run.app
// URL, localhost) is left alone.
const doodleHostPrefix = "doodle."

// site is an app with its own address, its own pages under one path and its own page file
type site struct {
	// hostPrefix is its address's first label and dot
	hostPrefix string
	// path is where its pages are (and the page file is path's name plus .html)
	path string
	// rootIcons are the icons and manifest browsers fetch from the site root on their own
	// (the tab, the home screen, push notifications), and the site's stand-ins for them
	rootIcons map[string]string
}

// rootIconsUnder points the root icons at a site's own, in dir
func rootIconsUnder(dir string) map[string]string {
	return map[string]string{
		"/favicon.ico":                      dir + "/favicon-32x32.png",
		"/favicon.svg":                      dir + "/favicon.svg",
		"/favicon-16x16.png":                dir + "/favicon-32x32.png",
		"/favicon-32x32.png":                dir + "/favicon-32x32.png",
		"/apple-touch-icon.png":             dir + "/apple-touch-icon.png",
		"/apple-touch-icon-precomposed.png": dir + "/apple-touch-icon.png",
		"/android-chrome-192x192.png":       dir + "/icon-192.png",
		"/android-chrome-512x512.png":       dir + "/icon-512.png",
		"/logo.png":                         dir + "/icon-192.png",
		"/manifest.json":                    dir + "/manifest.json",
		"/site.webmanifest":                 dir + "/manifest.json",
	}
}

// sites are the apps with an address of their own, beside the Daily Doodle's
var sites = []site{
	{hostPrefix: "crossword.", path: "/mini", rootIcons: rootIconsUnder("mini")},
	{hostPrefix: "wishlist.", path: "/wish", rootIcons: rootIconsUnder("wish")},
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

// siteFor is the site whose pages p is under, if any
func siteFor(p string) (site, bool) {
	for _, s := range sites {
		if underPath(p, s.path) {
			return s, true
		}
	}
	return site{}, false
}

// siteHosts keeps each app at its own address: Late Edition's pages on crossword.,
// Wishlist's on wishlist., the Daily Doodle's on doodle., each with its own tab icon and
// home-screen icon
func siteHosts(frontendDir string) gin.HandlerFunc {
	return func(c *gin.Context) {
		host := c.Request.Host
		p := c.Request.URL.Path

		// A page of some other site's goes to that site's address
		elsewhere := func(from string) bool {
			if !isPage(p) {
				return false
			}
			if other, ok := siteFor(p); ok && other.hostPrefix != from {
				c.Redirect(http.StatusFound, otherHost(c, from, other.hostPrefix))
				return true
			}
			return false
		}

		if strings.HasPrefix(host, doodleHostPrefix) {
			if elsewhere(doodleHostPrefix) {
				c.Abort()
				return
			}
			c.Next()
			return
		}
		for _, s := range sites {
			if !strings.HasPrefix(host, s.hostPrefix) {
				continue
			}
			switch {
			case p == "/":
				c.Redirect(http.StatusFound, s.path)
			// These apps sign in on their own pages, so the doodle app's sign-in has
			// nothing to do here
			case underPath(p, "/auth") && isPage(p):
				c.Redirect(http.StatusFound, s.path)
			case underPath(p, "/draw") && isPage(p):
				c.Redirect(http.StatusFound, otherHost(c, s.hostPrefix, doodleHostPrefix))
			case elsewhere(s.hostPrefix):
			default:
				if icon, ok := s.rootIcons[p]; ok {
					setFrontendCacheHeaders(c, p)
					c.File(filepath.Join(frontendDir, icon))
					c.Abort()
					return
				}
				c.Next()
				return
			}
			c.Abort()
			return
		}
		c.Next()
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
// for the Daily Doodle's pages, mini.html for Late Edition's and wish.html for Wishlist's
func serveFrontend(router *gin.Engine, frontendDir string) {
	// crossword.mattyp.app and wishlist.mattyp.app are the other apps' own addresses (the
	// same service as the doodle app)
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
	// Late Edition (the mini crossword) and Wishlist have their own pages: their names,
	// icons and manifests before any script runs, and in link previews
	for _, s := range sites {
		router.Group(s.path).GET("/*filepath", page(strings.TrimPrefix(s.path, "/")+".html"))
	}
}
