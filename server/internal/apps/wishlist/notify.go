package wishlist

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/config"
	"drawer-service-backend/internal/db/models"
	"drawer-service-backend/internal/db/queries"
	"drawer-service-backend/internal/notifications"
	"fmt"
	"log"
	"strings"
	"sync"
	"unicode/utf8"
)

// Notifications, list by list. Givers ring a list's bell to hear when its runners add
// something, or when a question about it is answered; what other givers buy is none of
// their business. Its runners hear from their side (a giver asks something, someone else
// running it adds something, something's bought), but only as much of what's bought as
// the surprise lets them see. Everything goes to Wishlist's own push subscriptions,
// never the Daily Doodle's, and none while Wishlist's notifications are paused.

// Notify is what a person hears about one list (src/wish/types.ts Notify)
type Notify struct {
	// Something's bought: claimed, or a giver posted something they got. Runners only.
	Bought bool `json:"bought"`
	// Its runners added something
	Added bool `json:"added"`
	// Runners: a giver asked something. Givers: a question was answered.
	Questions bool `json:"questions"`
}

func (n Notify) and(m Notify) Notify {
	return Notify{Bought: n.Bought && m.Bought, Added: n.Added && m.Added, Questions: n.Questions && m.Questions}
}

// ListNotify is what a person hears about a list, and what they could
// (src/wish/types.ts ListNotify)
type ListNotify struct {
	On  Notify `json:"on"`
	Can Notify `json:"can"`
}

// notifyCan is what this person may hear about. Givers, all but what's bought: that's
// for whoever runs the list. A runner, what they see: a surprise keeps what's bought from
// them, and with no one else running it, nobody else adds anything.
func (a access) notifyCan(admins int) Notify {
	if !a.admin {
		return Notify{Added: true, Questions: true}
	}
	return Notify{Bought: a.shown() != SeeNothing, Added: admins > 1, Questions: true}
}

// notifySettings is what userID hears about list listID, with a: theirs, or else the
// default (runners hear about all they can; givers about nothing until they ask)
func notifySettings(ctx context.Context, q querier, listID, userID string, a access) (ListNotify, error) {
	var admins int
	if err := q.QueryRowContext(ctx, `SELECT COUNT(*) FROM wishlist_admins WHERE wishlist_id = ?`, listID).Scan(&admins); err != nil {
		return ListNotify{}, err
	}
	can := a.notifyCan(admins)
	var on Notify
	err := q.QueryRowContext(ctx, `
		SELECT bought, added, questions FROM wishlist_notify WHERE wishlist_id = ? AND user_id = ?`,
		listID, userID).Scan(&on.Bought, &on.Added, &on.Questions)
	switch {
	case err == sql.ErrNoRows && a.admin:
		on = can
	case err != nil && err != sql.ErrNoRows:
		return ListNotify{}, err
	}
	return ListNotify{On: on.and(can), Can: can}, nil
}

// SetNotify changes what userID hears about a list they can see
func SetNotify(ctx context.Context, db *sql.DB, listID, userID string, in Notify) (ListNotify, error) {
	a, err := load(ctx, db, listID, userID)
	if err != nil {
		return ListNotify{}, err
	}
	if _, err := db.ExecContext(ctx, `
		INSERT INTO wishlist_notify (wishlist_id, user_id, bought, added, questions) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT (wishlist_id, user_id) DO UPDATE SET bought = excluded.bought, added = excluded.added, questions = excluded.questions`,
		listID, userID, in.Bought, in.Added, in.Questions); err != nil {
		return ListNotify{}, err
	}
	return notifySettings(ctx, db, listID, userID, a)
}

// muteSurprises switches off "something's bought" for everyone running list listID who
// it's now a surprise to, and keeps it off: lifting the surprise later doesn't switch it
// back on behind their backs, they turn it on again themselves. Run with every change to
// who runs a list and what they see.
func muteSurprises(ctx context.Context, q querier, listID string) error {
	rows, err := q.QueryContext(ctx, `SELECT user_id FROM wishlist_admins WHERE wishlist_id = ?`, listID)
	if err != nil {
		return err
	}
	var admins []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		admins = append(admins, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, id := range admins {
		a, err := load(ctx, q, listID, id)
		if err == ErrNotFound {
			continue
		}
		if err != nil {
			return err
		}
		if a.sees() != SeeNothing {
			continue
		}
		// No row yet is a runner's default (everything they may hear): keep the rest of it
		if _, err := q.ExecContext(ctx, `
			INSERT INTO wishlist_notify (wishlist_id, user_id, bought, added, questions) VALUES (?, ?, 0, 1, 1)
			ON CONFLICT (wishlist_id, user_id) DO UPDATE SET bought = 0`, listID, id); err != nil {
			return err
		}
	}
	return nil
}

// NotifyList is one list on the notifications page
type NotifyList struct {
	Summary
	Notify ListNotify `json:"notify"`
}

// Notifications is everything a person hears from Wishlist: whether it's all paused, and
// each list they run or that's shared with them (src/wish/types.ts Notifications)
type Notifications struct {
	Paused bool         `json:"paused"`
	Lists  []NotifyList `json:"lists"`
}

func AllNotifications(ctx context.Context, db *sql.DB, userID string) (Notifications, error) {
	paused, err := queries.AppNotificationsPaused(db, ctx, userID, notifications.AppWishlist)
	if err != nil {
		return Notifications{}, err
	}
	mine, err := Mine(ctx, db, userID)
	if err != nil {
		return Notifications{}, err
	}
	shared, err := Shared(ctx, db, userID)
	if err != nil {
		return Notifications{}, err
	}
	out := Notifications{Paused: paused, Lists: []NotifyList{}}
	for _, s := range append(mine, shared...) {
		a, err := load(ctx, db, s.ID, userID)
		if err != nil {
			return Notifications{}, err
		}
		n, err := notifySettings(ctx, db, s.ID, userID, a)
		if err != nil {
			return Notifications{}, err
		}
		out.Lists = append(out.Lists, NotifyList{Summary: s, Notify: n})
	}
	return out, nil
}

// SetPaused pauses all of Wishlist's notifications for userID, or unpauses them
func SetPaused(ctx context.Context, db *sql.DB, userID string, paused bool) error {
	return queries.SetAppNotificationsPaused(db, ctx, userID, notifications.AppWishlist, paused)
}

// What happened on a list, for notifying its people
const (
	// Its runners added something
	eventAdded = "added"
	// A giver posted something they got that wasn't on the list
	eventGot = "got"
	// A giver got some of something open: one kind of it
	eventGotSome = "gotSome"
	// Someone's getting something on it
	eventClaimed = "claimed"
	// A giver asked about something
	eventAsked = "asked"
	// A question was answered for the first time
	eventAnswered = "answered"
)

type event struct {
	kind    string
	listID  string
	actorID string
	// The thing it's about; 0 for several at once
	itemID int64
	// The thing's name, or several things' first
	itemName string
	// How many things were added at once
	count int
	// The question and its answer, and who asked it
	question, answer, askerID string
	// The thing is kept from runners who don't see everything: a gift a friend posted as
	// bought, or something added by someone no longer running the list (itemHidden)
	hidden bool
}

// notice is what one person is told of e, or ok false if they're not to hear of it
func notice(e event, a access, n Notify, userID, actor, listTitle string) (models.NotificationData, bool) {
	// Never about something you did yourself, whatever you've switched on
	if userID == e.actorID {
		return models.NotificationData{}, false
	}
	data := models.NotificationData{
		Type:   models.NotificationTypeWishlist,
		Title:  listTitle,
		URL:    "/wish/" + e.listID,
		UserID: e.actorID,
		Action: e.kind,
	}
	if e.itemID != 0 {
		data.URL += fmt.Sprintf("?sheet=item-%d", e.itemID)
	}
	thing := quoted(e.itemName)
	switch e.kind {
	case eventAdded:
		if !n.Added {
			return data, false
		}
		data.Body = fmt.Sprintf("%s added %s", actor, thing)
		if e.count > 1 {
			data.Body = fmt.Sprintf("%s added %s and %d more", actor, thing, e.count-1)
		}
	case eventGot:
		// Only runners, and only when nothing's a surprise
		if !n.Bought || !a.admin || a.shown() != SeeEverything {
			return data, false
		}
		data.Body = fmt.Sprintf("%s got %s, which wasn't on the list", actor, thing)
		if e.count > 1 {
			data.Body = fmt.Sprintf("%s got %d things that weren't on the list", actor, e.count)
		}
	case eventGotSome:
		// A gift like one got off the list: only runners, and only when nothing's a surprise
		if !n.Bought || !a.admin || a.shown() != SeeEverything {
			return data, false
		}
		data.Body = fmt.Sprintf("%s got some: %s", actor, thing)
	case eventClaimed:
		if !n.Bought || !a.admin || (e.hidden && a.shown() != SeeEverything) {
			return data, false
		}
		switch {
		case a.admin && a.shown() == SeeNothing:
			return data, false
		case a.admin && a.shown() == SeeTaken:
			// That it's taken, not by whom
			data.Body = fmt.Sprintf("%s was taken", thing)
			data.UserID = ""
		default:
			data.Body = fmt.Sprintf("%s is getting %s", actor, thing)
		}
	case eventAsked:
		// Not about a thing kept from them: its name alone gives away that it was got
		if !a.admin || !n.Questions || (e.hidden && a.shown() != SeeEverything) {
			return data, false
		}
		data.URL = "/wish/" + e.listID + "?sheet=questions"
		asker := actor
		// Asking gives away who might be getting it, so it's hidden as the list hides claims
		if a.shown() != SeeEverything {
			asker = "someone"
			data.UserID = ""
		}
		data.Body = fmt.Sprintf("%s asked about %s: %s", asker, thing, quoted(e.question))
	case eventAnswered:
		// The asker always hears back; other givers when they've asked to
		if userID != e.askerID && (a.admin || !n.Questions) {
			return data, false
		}
		data.Body = fmt.Sprintf("%s answered %s: %s", actor, quoted(e.question), e.answer)
	default:
		return data, false
	}
	return data, true
}

// quoted is s in curly quotes, cut short if it's long
func quoted(s string) string {
	const most = 60
	if utf8.RuneCountInString(s) > most {
		s = strings.TrimSpace(string([]rune(s)[:most-1])) + "…"
	}
	return "“" + s + "”"
}

// notifier tells a list's people what happened on it
type notifier struct {
	db  *sql.DB
	cfg *config.Config
}

// send tells everyone who's to hear of e: its runners and the givers who rang its bell,
// as each of them sees the list, but never whoever did it. Failures are only logged: the
// change itself went through.
func (nt notifier) send(ctx context.Context, e event) {
	if nt.cfg == nil || nt.cfg.VAPIDPublicKey == "" || nt.cfg.VAPIDPrivateKey == "" {
		return
	}
	// Without knowing who did it, they couldn't be left out: send nothing
	if e.actorID == "" {
		return
	}
	sends, err := notices(ctx, nt.db, e)
	if err != nil {
		log.Printf("wishlist notify %s on %s: %v", e.kind, e.listID, err)
		return
	}
	// Everyone at once, so the change waits on the slowest push, not their sum
	var wg sync.WaitGroup
	for _, s := range sends {
		// The last word: nobody is told about what they did themselves
		if s.to == e.actorID {
			continue
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := notifications.SendAppNotification(nt.db, notifications.AppWishlist, s.to, s.data, nt.cfg); err != nil {
				log.Printf("wishlist notify %s: %v", s.to, err)
			}
		}()
	}
	wg.Wait()
}

// outgoing is one person's notification
type outgoing struct {
	to   string
	data models.NotificationData
}

// notices is who's to hear of e, and what each is told
func notices(ctx context.Context, db *sql.DB, e event) ([]outgoing, error) {
	var title, kind, forName, forUserID, date string
	if err := db.QueryRowContext(ctx, `SELECT title, kind, for_name, COALESCE(for_user, ''), COALESCE(occasion_date, '') FROM wishlists WHERE id = ?`, e.listID).Scan(&title, &kind, &forName, &forUserID, &date); err != nil {
		return nil, err
	}
	// A list whose day has passed is over: nobody hears of it any more
	if ended(date) {
		return nil, nil
	}
	forUser, err := userByID(ctx, db, forUserID)
	if err != nil {
		return nil, err
	}
	forName = forNameOf(forUser, forName)
	listAdmins, err := admins(ctx, db, e.listID)
	if err != nil {
		return nil, err
	}
	actor, err := userByID(ctx, db, e.actorID)
	if err != nil {
		return nil, err
	}
	actorName := "someone"
	if actor != nil {
		actorName = firstNameOf(*actor)
	}
	rows, err := db.QueryContext(ctx, `
		SELECT user_id FROM wishlist_admins WHERE wishlist_id = ?
		UNION SELECT user_id FROM wishlist_notify WHERE wishlist_id = ?
		UNION SELECT ? WHERE ? != ''`, e.listID, e.listID, e.askerID, e.askerID)
	if err != nil {
		return nil, err
	}
	var people []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, err
		}
		if id != e.actorID {
			people = append(people, id)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	var sends []outgoing
	for _, id := range people {
		// As they see it now: someone who can't see it any more hears nothing
		a, err := load(ctx, db, e.listID, id)
		if err == ErrNotFound {
			continue
		}
		if err != nil {
			return nil, err
		}
		n, err := notifySettings(ctx, db, e.listID, id, a)
		if err != nil {
			return nil, err
		}
		if data, ok := notice(e, a, n.On, id, actorName, titleOf(title, kind, forName, forUserID, listAdmins, id)); ok {
			sends = append(sends, outgoing{id, data})
		}
	}
	return sends, nil
}

// firstNameOf is what a notification calls someone: their first name, or username
func firstNameOf(u models.User) string {
	if first, _, _ := strings.Cut(strings.TrimSpace(u.FullName), " "); first != "" {
		return first
	}
	return u.Username
}

// itemName is the name of thing itemID
func itemName(ctx context.Context, db *sql.DB, itemID int64) (string, error) {
	var name string
	err := db.QueryRowContext(ctx, `SELECT name FROM wishlist_items WHERE id = ?`, itemID).Scan(&name)
	return name, err
}

// itemHidden is whether a thing is kept from runners who don't see everything, as Get and
// loadItem keep it: a gift posted as bought, or something added by someone not running it
func itemHidden(ctx context.Context, db *sql.DB, itemID int64) (bool, error) {
	var hidden bool
	err := db.QueryRowContext(ctx, `
		SELECT i.extra OR NOT EXISTS (SELECT 1 FROM wishlist_admins a WHERE a.wishlist_id = i.wishlist_id AND a.user_id = i.added_by)
		FROM wishlist_items i WHERE i.id = ?`, itemID).Scan(&hidden)
	return hidden, err
}

// questionBefore is a question as it was before a change: who asked it, what, and its
// answer so far
func questionBefore(ctx context.Context, db *sql.DB, questionID int64) (askedBy, question, answer string, err error) {
	err = db.QueryRowContext(ctx, `
		SELECT asked_by, question, answer FROM wishlist_item_questions WHERE id = ?`, questionID).Scan(&askedBy, &question, &answer)
	return
}
