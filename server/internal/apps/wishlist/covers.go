package wishlist

import (
	"context"
	"database/sql"
	"encoding/base64"
	"net/http"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
)

// A list's own cover picture: a photo its runners pick, shown behind the top of the list in
// place of the drawn background its words pick (src/wish/covers). Picking one is hidden in
// the app for now (src/wish/Cover.tsx CUSTOM_COVERS); these endpoints stay so it can come
// back. The picture is kept in the database, shrunk by the browser first, and served from a
// link with a random key, new each time it's changed, so browsers can keep it for good and
// an <img> can load it without signing in.

const (
	// coverMaxBytes is the largest picture taken. The browser shrinks it to well under this.
	coverMaxBytes = 3 << 20
	// coverKeyLength is how long a cover's key is: enough that nobody guesses one
	coverKeyLength = 20
)

// coverTypes are the kinds of picture a cover may be
var coverTypes = []string{"image/jpeg", "image/png", "image/webp"}

// Cover is a list's cover picture as the page shows it (src/wish/types.ts Cover)
type Cover struct {
	// Where it's served, under the API: /wishlist/covers/<key>
	URL string `json:"url"`
	// Which part of the picture shows, top (0) to bottom (100)
	Y int `json:"y"`
}

// CoverInput is a new cover picture, or the current one moved
type CoverInput struct {
	// The picture as a data URL (data:image/jpeg;base64,…); "" keeps the current one
	Image string `json:"image"`
	Y     int    `json:"y"`
}

func coverURL(key string) string { return "/wishlist/covers/" + key }

// coverOf is the list's cover, or nil when it has none
func coverOf(ctx context.Context, q querier, listID string) (*Cover, error) {
	var key string
	var y int
	err := q.QueryRowContext(ctx, `SELECT key, focus_y FROM wishlist_covers WHERE wishlist_id = ?`, listID).Scan(&key, &y)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &Cover{URL: coverURL(key), Y: y}, nil
}

// decodeCover is a data URL's picture and its type, if it's a picture a cover may be
func decodeCover(dataURL string) ([]byte, string, error) {
	_, encoded, ok := strings.Cut(dataURL, ";base64,")
	if !ok || !strings.HasPrefix(dataURL, "data:") {
		return nil, "", invalid("That picture didn't come through right")
	}
	if base64.StdEncoding.DecodedLen(len(encoded)) > coverMaxBytes+3 {
		return nil, "", invalid("That picture's too big")
	}
	image, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, "", invalid("That picture didn't come through right")
	}
	if len(image) > coverMaxBytes {
		return nil, "", invalid("That picture's too big")
	}
	// What the bytes are, not what the browser said they are
	kind := http.DetectContentType(image)
	for _, t := range coverTypes {
		if kind == t {
			return image, kind, nil
		}
	}
	return nil, "", invalid("That isn't a picture we can use")
}

// SetCover gives a list a new cover picture, or moves the one it has. Only its admins may.
func SetCover(ctx context.Context, db *sql.DB, listID, userID string, in CoverInput) error {
	a, err := load(ctx, db, listID, userID)
	if err != nil {
		return err
	}
	if !a.admin {
		return ErrForbidden
	}
	y := min(max(in.Y, 0), 100)
	if in.Image == "" {
		res, err := db.ExecContext(ctx, `UPDATE wishlist_covers SET focus_y = ? WHERE wishlist_id = ?`, y, listID)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return invalid("Pick a picture first")
		}
		return nil
	}
	image, kind, err := decodeCover(in.Image)
	if err != nil {
		return err
	}
	key, err := newKey(coverKeyLength)
	if err != nil {
		return err
	}
	_, err = db.ExecContext(ctx, `
		INSERT INTO wishlist_covers (wishlist_id, key, image, content_type, focus_y) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT (wishlist_id) DO UPDATE SET key = excluded.key, image = excluded.image,
			content_type = excluded.content_type, focus_y = excluded.focus_y, updated_at = CURRENT_TIMESTAMP`,
		listID, key, image, kind, y)
	return err
}

// RemoveCover takes a list's cover picture away. Only its admins may.
func RemoveCover(ctx context.Context, db *sql.DB, listID, userID string) error {
	a, err := load(ctx, db, listID, userID)
	if err != nil {
		return err
	}
	if !a.admin {
		return ErrForbidden
	}
	_, err = db.ExecContext(ctx, `DELETE FROM wishlist_covers WHERE wishlist_id = ?`, listID)
	return err
}

// CoverImage is the picture with that key and its type, or ErrNotFound
func CoverImage(ctx context.Context, db *sql.DB, key string) ([]byte, string, error) {
	var image []byte
	var kind string
	err := db.QueryRowContext(ctx, `SELECT image, content_type FROM wishlist_covers WHERE key = ?`, key).Scan(&image, &kind)
	if err == sql.ErrNoRows {
		return nil, "", ErrNotFound
	}
	return image, kind, err
}

func (h handlers) setCover(c *gin.Context) {
	var in CoverInput
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, "setCover", invalid("That didn't come through right"))
		return
	}
	if err := SetCover(c.Request.Context(), h.db, c.Param("id"), me(c), in); err != nil {
		fail(c, "setCover", err)
		return
	}
	h.respondWithList(c, c.Param("id"))
}

func (h handlers) removeCover(c *gin.Context) {
	if err := RemoveCover(c.Request.Context(), h.db, c.Param("id"), me(c)); err != nil {
		fail(c, "removeCover", err)
		return
	}
	h.respondWithList(c, c.Param("id"))
}

// cover serves a cover picture. A key names one picture for good, so it's kept forever.
func (h handlers) cover(c *gin.Context) {
	image, kind, err := CoverImage(c.Request.Context(), h.db, c.Param("key"))
	if err != nil {
		if err == ErrNotFound {
			c.Status(http.StatusNotFound)
			return
		}
		fail(c, "cover", err)
		return
	}
	c.Header("Cache-Control", "public, max-age=31536000, immutable")
	c.Header("X-Content-Type-Options", "nosniff")
	// The page reads its colors to tint the top bar over it, from wherever it's served
	c.Header("Access-Control-Allow-Origin", "*")
	c.Data(http.StatusOK, kind, image)
}

// artName is what a drawn background's name may be: its file's, in src/wish/covers/art
var artName = regexp.MustCompile(`^[a-z0-9-]{1,40}$`)

// SetArt picks the drawn background a list wears, by name, or "" to go back to the one
// its words pick. Which names are drawn is the app's to know; anything it doesn't have
// falls back to the words there. Only the list's admins may.
func SetArt(ctx context.Context, db *sql.DB, listID, userID, art string) error {
	a, err := load(ctx, db, listID, userID)
	if err != nil {
		return err
	}
	if !a.admin {
		return ErrForbidden
	}
	if art != "" && !artName.MatchString(art) {
		return invalid("That isn't one of the backgrounds")
	}
	_, err = db.ExecContext(ctx, `UPDATE wishlists SET art = ? WHERE id = ?`, art, listID)
	return err
}

func (h handlers) setArt(c *gin.Context) {
	var in struct {
		Art string `json:"art"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, "setArt", invalid("That didn't come through right"))
		return
	}
	if err := SetArt(c.Request.Context(), h.db, c.Param("id"), me(c), in.Art); err != nil {
		fail(c, "setArt", err)
		return
	}
	h.respondWithList(c, c.Param("id"))
}
