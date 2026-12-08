// Package wishlist is Wishlist (wishlist.mattyp.app): lists people make for an occasion
// (their own birthday, their kid's, a couple's Christmas) that friends can see, claim
// gifts from and suggest ideas for. A short walkthrough sets each one up: who it's for, the
// occasion, who runs it, who sees it, and how much its admins see of what's been bought.
package wishlist

import (
	"database/sql"
	"drawer-service-backend/internal/apps"
	"drawer-service-backend/internal/middleware"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
)

var App = apps.App{
	Name:   "wishlist",
	Routes: routes,
	// Finds pictures for things that have none, a few each tick
	Tick: tickFillPictures,
}

func routes(r apps.Routers) {
	h := handlers{db: r.DB, previews: newPreviewer(false), imageSearch: sharedImageSearcher(), notify: notifier{db: r.DB, cfg: r.Cfg}}
	g := r.Authed.Group("/wishlist")
	g.GET("/friends", h.friends)
	// What a pasted link is selling: its name, picture and price
	g.GET("/preview", h.preview)
	// Pictures of a thing that came without one
	g.GET("/images", h.images)
	g.GET("/lists", h.home)
	g.POST("/lists", h.create)
	g.GET("/lists/:id", h.get)
	g.PUT("/lists/:id", h.change)
	g.DELETE("/lists/:id", h.delete)
	// The drawn background its runners picked, or "" to leave it to the list's words
	g.PUT("/lists/:id/art", h.setArt)
	// A list's own cover picture (hidden in the app for now)
	g.PUT("/lists/:id/cover", h.setCover)
	g.DELETE("/lists/:id/cover", h.removeCover)
	// An <img> loads a cover without signing in: its key is the secret
	r.Public.GET("/wishlist/covers/:key", h.cover)
	g.POST("/lists/:id/items", h.addItem)
	// A pasted list's worth at once
	g.POST("/lists/:id/items/batch", h.addItems)
	g.PUT("/lists/:id/items/:item", h.itemAction("editItem", h.editItem))
	g.DELETE("/lists/:id/items/:item", h.itemAction("removeItem", h.removeItem))
	g.POST("/lists/:id/items/:item/accept", h.itemAction("acceptSuggestion", h.accept))
	g.POST("/lists/:id/items/:item/claim", h.itemAction("claim", h.claim))
	g.DELETE("/lists/:id/items/:item/claim", h.itemAction("unclaim", h.unclaim))
	// "I got some": one kind of it, leaving it open for the others
	g.POST("/lists/:id/items/:item/some", h.itemAction("getSome", h.getSome))
	g.POST("/lists/:id/items/:item/questions", h.itemAction("askQuestion", h.ask))
	g.PUT("/lists/:id/items/:item/questions/:question", h.itemAction("answerQuestion", h.answer))
	g.DELETE("/lists/:id/items/:item/questions/:question", h.itemAction("removeQuestion", h.removeQuestion))
	// What you hear about one list, and about all of them (Wishlist's alone)
	g.PUT("/lists/:id/notify", h.setNotify)
	g.GET("/notifications", h.notifications)
	g.PUT("/notifications", h.setPaused)
}

type handlers struct {
	db          *sql.DB
	previews    *previewer
	imageSearch *imageSearcher
	notify      notifier
}

// fail answers with what went wrong: the person's own mistakes in words, the rest logged
func fail(c *gin.Context, caller string, err error) {
	var bad InvalidError
	switch {
	case errors.As(err, &bad):
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": bad.Message})
	case errors.Is(err, ErrNotFound):
		c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"error": "That list isn't here, or isn't shared with you"})
	case errors.Is(err, ErrForbidden):
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "That's not yours to change"})
	case errors.Is(err, ErrTaken):
		c.AbortWithStatusJSON(http.StatusConflict, gin.H{"error": "Someone's already getting that"})
	default:
		log.Printf("wishlist %s: %v", caller, err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong"})
	}
}

func me(c *gin.Context) string { return middleware.GetUser(c).ID }

func (h handlers) friends(c *gin.Context) {
	friends, err := Friends(c.Request.Context(), h.db, me(c))
	if err != nil {
		fail(c, "friends", err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"friends": friends})
}

func (h handlers) home(c *gin.Context) {
	ctx := c.Request.Context()
	mine, err := Mine(ctx, h.db, me(c))
	if err != nil {
		fail(c, "home", err)
		return
	}
	shared, err := Shared(ctx, h.db, me(c))
	if err != nil {
		fail(c, "home", err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"mine": mine, "shared": shared})
}

func (h handlers) create(c *gin.Context) {
	var in NewList
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, "create", invalid("That didn't come through right"))
		return
	}
	id, err := Create(c.Request.Context(), h.db, me(c), in)
	if err != nil {
		fail(c, "create", err)
		return
	}
	h.respondWithList(c, id)
}

func (h handlers) respondWithList(c *gin.Context, id string) {
	list, err := Get(c.Request.Context(), h.db, id, me(c))
	if err != nil {
		fail(c, "get", err)
		return
	}
	c.JSON(http.StatusOK, list)
}

func (h handlers) get(c *gin.Context) { h.respondWithList(c, c.Param("id")) }

func (h handlers) change(c *gin.Context) {
	var in Update
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, "change", invalid("That didn't come through right"))
		return
	}
	if err := Change(c.Request.Context(), h.db, c.Param("id"), me(c), in); err != nil {
		fail(c, "change", err)
		return
	}
	h.respondWithList(c, c.Param("id"))
}

func (h handlers) delete(c *gin.Context) {
	if err := Delete(c.Request.Context(), h.db, c.Param("id"), me(c)); err != nil {
		fail(c, "delete", err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (h handlers) addItem(c *gin.Context) {
	var in ItemInput
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, "addItem", invalid("That didn't come through right"))
		return
	}
	if err := AddItem(c.Request.Context(), h.db, c.Param("id"), me(c), in); err != nil {
		fail(c, "addItem", err)
		return
	}
	h.notifyAdded(c, []ItemInput{in})
	h.respondWithList(c, c.Param("id"))
}

func (h handlers) addItems(c *gin.Context) {
	var in struct {
		Items []ItemInput `json:"items"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, "addItems", invalid("That didn't come through right"))
		return
	}
	if err := AddItems(c.Request.Context(), h.db, c.Param("id"), me(c), in.Items); err != nil {
		fail(c, "addItems", err)
		return
	}
	h.notifyAdded(c, in.Items)
	h.respondWithList(c, c.Param("id"))
}

// notifyAdded tells a list's people things were added: a runner's are new on the list, a
// giver's are gifts they got that weren't on it
func (h handlers) notifyAdded(c *gin.Context, items []ItemInput) {
	ctx := c.Request.Context()
	listID := c.Param("id")
	a, err := load(ctx, h.db, listID, me(c))
	if err != nil || len(items) == 0 {
		return
	}
	e := event{kind: eventAdded, listID: listID, actorID: me(c), itemName: strings.TrimSpace(items[0].Name), count: len(items)}
	if !a.admin {
		e.kind = eventGot
	}
	if len(items) == 1 {
		// The thing just added: the newest of this person's on the list
		_ = h.db.QueryRowContext(ctx, `
			SELECT id FROM wishlist_items WHERE wishlist_id = ? AND added_by = ? ORDER BY id DESC LIMIT 1`,
			listID, me(c)).Scan(&e.itemID)
	}
	h.notify.send(ctx, e)
}

// itemAction runs one of the item changes on the :item in the path, then answers with the
// list as it is now
func (h handlers) itemAction(caller string, act func(c *gin.Context, listID string, itemID int64) error) gin.HandlerFunc {
	return func(c *gin.Context) {
		itemID, err := strconv.ParseInt(c.Param("item"), 10, 64)
		if err != nil {
			fail(c, caller, ErrNotFound)
			return
		}
		if err := act(c, c.Param("id"), itemID); err != nil {
			fail(c, caller, err)
			return
		}
		h.respondWithList(c, c.Param("id"))
	}
}

func (h handlers) editItem(c *gin.Context, listID string, itemID int64) error {
	var in ItemInput
	if err := c.ShouldBindJSON(&in); err != nil {
		return invalid("That didn't come through right")
	}
	return EditItem(c.Request.Context(), h.db, listID, itemID, me(c), in)
}

func (h handlers) removeItem(c *gin.Context, listID string, itemID int64) error {
	return RemoveItem(c.Request.Context(), h.db, listID, itemID, me(c))
}

func (h handlers) accept(c *gin.Context, listID string, itemID int64) error {
	return AcceptSuggestion(c.Request.Context(), h.db, listID, itemID, me(c))
}

func (h handlers) claim(c *gin.Context, listID string, itemID int64) error {
	ctx := c.Request.Context()
	var before sql.NullString
	if err := h.db.QueryRowContext(ctx, `SELECT claimed_by FROM wishlist_items WHERE id = ?`, itemID).Scan(&before); err != nil && err != sql.ErrNoRows {
		return err
	}
	if err := ClaimItem(ctx, h.db, listID, itemID, me(c)); err != nil {
		return err
	}
	// Claiming what you already have isn't news
	if before.String != me(c) {
		h.notifyItem(c, event{kind: eventClaimed, listID: listID, actorID: me(c), itemID: itemID})
	}
	return nil
}

// notifyItem sends e, about one thing, with the thing's name
func (h handlers) notifyItem(c *gin.Context, e event) {
	ctx := c.Request.Context()
	name, err := itemName(ctx, h.db, e.itemID)
	if err != nil {
		log.Printf("wishlist notify %s: %v", e.kind, err)
		return
	}
	e.itemName = name
	if e.hidden, err = itemHidden(ctx, h.db, e.itemID); err != nil {
		log.Printf("wishlist notify %s: %v", e.kind, err)
		return
	}
	h.notify.send(ctx, e)
}

func (h handlers) getSome(c *gin.Context, listID string, itemID int64) error {
	var in struct {
		// Which one they got: "" for the thing itself
		Which string `json:"which"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		return invalid("That didn't come through right")
	}
	ctx := c.Request.Context()
	id, err := GetSome(ctx, h.db, listID, itemID, me(c), in.Which)
	if err != nil {
		return err
	}
	// Named for what they got, opening the thing it's some of
	name, err := itemName(ctx, h.db, id)
	if err != nil {
		log.Printf("wishlist notify %s: %v", eventGotSome, err)
		return nil
	}
	h.notify.send(ctx, event{kind: eventGotSome, listID: listID, actorID: me(c), itemID: itemID, itemName: name, hidden: true})
	return nil
}

func (h handlers) unclaim(c *gin.Context, listID string, itemID int64) error {
	return Unclaim(c.Request.Context(), h.db, listID, itemID, me(c))
}

// questionID is the :question in the path
func questionID(c *gin.Context) (int64, error) {
	id, err := strconv.ParseInt(c.Param("question"), 10, 64)
	if err != nil {
		return 0, ErrNotFound
	}
	return id, nil
}

func (h handlers) ask(c *gin.Context, listID string, itemID int64) error {
	var in struct {
		Question string `json:"question"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		return invalid("That didn't come through right")
	}
	if err := AskQuestion(c.Request.Context(), h.db, listID, itemID, me(c), in.Question); err != nil {
		return err
	}
	h.notifyItem(c, event{kind: eventAsked, listID: listID, actorID: me(c), itemID: itemID, question: strings.TrimSpace(in.Question)})
	return nil
}

func (h handlers) answer(c *gin.Context, listID string, itemID int64) error {
	id, err := questionID(c)
	if err != nil {
		return err
	}
	var in struct {
		Answer string `json:"answer"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		return invalid("That didn't come through right")
	}
	askedBy, question, before, err := questionBefore(c.Request.Context(), h.db, id)
	if err != nil && err != sql.ErrNoRows {
		return err
	}
	if err := AnswerQuestion(c.Request.Context(), h.db, listID, itemID, id, me(c), in.Answer); err != nil {
		return err
	}
	// Only its first answer: changing the words isn't news
	if before == "" {
		h.notifyItem(c, event{kind: eventAnswered, listID: listID, actorID: me(c), itemID: itemID,
			question: question, answer: strings.TrimSpace(in.Answer), askerID: askedBy})
	}
	return nil
}

func (h handlers) setNotify(c *gin.Context) {
	var in Notify
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, "setNotify", invalid("That didn't come through right"))
		return
	}
	n, err := SetNotify(c.Request.Context(), h.db, c.Param("id"), me(c), in)
	if err != nil {
		fail(c, "setNotify", err)
		return
	}
	c.JSON(http.StatusOK, n)
}

func (h handlers) notifications(c *gin.Context) {
	all, err := AllNotifications(c.Request.Context(), h.db, me(c))
	if err != nil {
		fail(c, "notifications", err)
		return
	}
	c.JSON(http.StatusOK, all)
}

func (h handlers) setPaused(c *gin.Context) {
	var in struct {
		Paused bool `json:"paused"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, "setPaused", invalid("That didn't come through right"))
		return
	}
	if err := SetPaused(c.Request.Context(), h.db, me(c), in.Paused); err != nil {
		fail(c, "setPaused", err)
		return
	}
	h.notifications(c)
}

func (h handlers) removeQuestion(c *gin.Context, listID string, itemID int64) error {
	id, err := questionID(c)
	if err != nil {
		return err
	}
	return RemoveQuestion(c.Request.Context(), h.db, listID, itemID, id, me(c))
}
