package wishlist

import (
	"context"
	"database/sql"
	"sort"
	"strings"
	"testing"
)

// told is who hears of e, and what, as "who: body" sorted by who
func told(t *testing.T, db *sql.DB, e event) []string {
	t.Helper()
	sends, err := notices(context.Background(), db, e)
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, s := range sends {
		out = append(out, s.to+": "+s.data.Body)
	}
	sort.Strings(out)
	return out
}

func TestNotify(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	// ann's birthday list, seen by her friends bo and dee, and a surprise to her
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeNothing}, Items: []ItemInput{{Name: "book"}, {Name: "kite"}}})
	list := mustGet(t, db, id, "ann")
	book, kite := list.Items[0].ID, list.Items[1].ID

	// ann runs it alone and it's a surprise: she hears of questions only, by default
	if n := list.Notify; n.Can != (Notify{Questions: true}) || n.On != (Notify{Questions: true}) {
		t.Fatalf("ann: %+v", n)
	}
	// Givers hear nothing until they ring the bell, and never what's bought
	if n := mustGet(t, db, id, "bo").Notify; n.On != (Notify{}) || n.Can != (Notify{Added: true, Questions: true}) {
		t.Fatalf("bo: %+v", n)
	}
	// Asking for what's bought anyway gets only the rest
	if n, err := SetNotify(ctx, db, id, "bo", Notify{Bought: true, Added: true, Questions: true}); err != nil || n.On != n.Can {
		t.Fatalf("bo ringing: %+v %v", n, err)
	}
	// Nobody can ring the bell of a list they can't see
	if _, err := SetNotify(ctx, db, id, "cy", Notify{Bought: true}); err != ErrNotFound {
		t.Fatalf("cy ringing: %v", err)
	}

	// dee claims the book: nobody hears. bo's a giver; ann, it's a surprise; dee did it
	if got := told(t, db, event{kind: eventClaimed, listID: id, actorID: "dee", itemID: book, itemName: "book"}); len(got) != 0 {
		t.Fatalf("claimed: %v", got)
	}
	// ann adds things: bo hears
	if got := told(t, db, event{kind: eventAdded, listID: id, actorID: "ann", itemName: "yo-yo", count: 3}); strings.Join(got, "|") != "bo: ann added “yo-yo” and 2 more" {
		t.Fatalf("added: %v", got)
	}
	// A giver's gift off the list: other givers don't hear, nor ann, it's a surprise
	if got := told(t, db, event{kind: eventGot, listID: id, actorID: "dee", itemName: "socks", count: 1}); len(got) != 0 {
		t.Fatalf("got: %v", got)
	}
	// bo asks: ann hears, without who asked
	if got := told(t, db, event{kind: eventAsked, listID: id, actorID: "bo", itemID: kite, itemName: "kite", question: "which color?"}); strings.Join(got, "|") != "ann: someone asked about “kite”: “which color?”" {
		t.Fatalf("asked: %v", got)
	}
	// dee asks, and ann answers: dee hears back without ringing; bo rang, so hears too
	answered := event{kind: eventAnswered, listID: id, actorID: "ann", itemID: kite, itemName: "kite", question: "how big?", answer: "big", askerID: "dee"}
	if got := told(t, db, answered); strings.Join(got, "|") != "bo: ann answered “how big?”: big|dee: ann answered “how big?”: big" {
		t.Fatalf("answered: %v", got)
	}

	// ann turns questions off; bo turns everything off
	if _, err := SetNotify(ctx, db, id, "ann", Notify{}); err != nil {
		t.Fatal(err)
	}
	if _, err := SetNotify(ctx, db, id, "bo", Notify{}); err != nil {
		t.Fatal(err)
	}
	if got := told(t, db, event{kind: eventAsked, listID: id, actorID: "bo", itemID: kite, itemName: "kite", question: "really?"}); len(got) != 0 {
		t.Fatalf("asked, all off: %v", got)
	}
	if got := told(t, db, answered); strings.Join(got, "|") != "dee: ann answered “how big?”: big" {
		t.Fatalf("answered, bo off: %v", got)
	}

	// Once ann only sees that things are taken, she hears that much
	if err := Change(ctx, db, id, "ann", Update{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeTaken}}); err != nil {
		t.Fatal(err)
	}
	if _, err := SetNotify(ctx, db, id, "ann", Notify{Bought: true}); err != nil {
		t.Fatal(err)
	}
	if got := told(t, db, event{kind: eventClaimed, listID: id, actorID: "dee", itemID: kite, itemName: "kite"}); strings.Join(got, "|") != "ann: “kite” was taken" {
		t.Fatalf("claimed, taken: %v", got)
	}

	// The notifications page lists it, with what ann hears
	all, err := AllNotifications(ctx, db, "ann")
	if err != nil || all.Paused || len(all.Lists) != 1 || all.Lists[0].Notify.On != (Notify{Bought: true}) {
		t.Fatalf("ann's notifications: %+v %v", all, err)
	}
	if err := SetPaused(ctx, db, "ann", true); err != nil {
		t.Fatal(err)
	}
	if all, _ := AllNotifications(ctx, db, "ann"); !all.Paused {
		t.Fatal("not paused")
	}
}

// Turning a list into a surprise switches off what's bought for whoever it's now a
// surprise to, and lifting the surprise leaves it off until they switch it on again
func TestSurpriseMutesBought(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeEverything}, Items: []ItemInput{{Name: "book"}}})
	book := mustGet(t, db, id, "ann").Items[0].ID
	if on := mustGet(t, db, id, "ann").Notify.On; !on.Bought || !on.Questions {
		t.Fatalf("before the surprise: %+v", on)
	}

	surprise := func(see string) {
		t.Helper()
		if err := Change(ctx, db, id, "ann", Update{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": see}}); err != nil {
			t.Fatal(err)
		}
	}
	surprise(SeeNothing)
	if n := mustGet(t, db, id, "ann").Notify; n.On.Bought || n.Can.Bought || !n.On.Questions {
		t.Fatalf("a surprise: %+v", n)
	}
	if got := told(t, db, event{kind: eventClaimed, listID: id, actorID: "bo", itemID: book, itemName: "book"}); len(got) != 0 {
		t.Fatalf("told of a claim on a surprise: %v", got)
	}

	// No longer a surprise: she may hear of it again, but only once she says so
	surprise(SeeEverything)
	if n := mustGet(t, db, id, "ann").Notify; n.On.Bought || !n.Can.Bought || !n.On.Questions {
		t.Fatalf("surprise lifted: %+v", n)
	}
	if _, err := SetNotify(ctx, db, id, "ann", Notify{Bought: true, Questions: true}); err != nil {
		t.Fatal(err)
	}
	if got := told(t, db, event{kind: eventClaimed, listID: id, actorID: "bo", itemID: book, itemName: "book"}); strings.Join(got, "|") != "ann: bo is getting “book”" {
		t.Fatalf("switched back on: %v", got)
	}

	// A list made as a surprise starts with it off too, so lifting it later doesn't ring
	id2 := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeNothing}})
	if err := Change(ctx, db, id2, "ann", Update{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeTaken}}); err != nil {
		t.Fatal(err)
	}
	if n := mustGet(t, db, id2, "ann").Notify; n.On.Bought || !n.Can.Bought {
		t.Fatalf("made a surprise, then lifted: %+v", n)
	}
}

// Whoever did something never hears about it, whatever they've switched on: as a runner,
// as a giver, and as the one who asked the question being answered
func TestNeverToldOfYourOwn(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	// ann and bo run it together and see everything; dee is a giver
	id := mustCreate(t, db, NewList{Settings: settings(KindUs, VisibleFriends), Admins: []string{"bo"},
		AdminSees: AdminSees{"ann": SeeEverything, "bo": SeeEverything}, Items: []ItemInput{{Name: "book"}}})
	book := mustGet(t, db, id, "ann").Items[0].ID
	everything := Notify{Bought: true, Added: true, Questions: true}
	for _, who := range []string{"ann", "bo", "dee"} {
		if _, err := SetNotify(ctx, db, id, who, everything); err != nil {
			t.Fatal(err)
		}
	}

	events := []event{
		{kind: eventAdded, actorID: "ann", itemName: "kite", count: 1},
		{kind: eventGot, actorID: "dee", itemName: "socks", count: 1},
		{kind: eventClaimed, actorID: "dee", itemID: book, itemName: "book"},
		{kind: eventClaimed, actorID: "ann", itemID: book, itemName: "book"},
		{kind: eventAsked, actorID: "dee", itemID: book, itemName: "book", question: "which?"},
		{kind: eventAnswered, actorID: "ann", itemID: book, itemName: "book", question: "which?", answer: "red", askerID: "dee"},
		// Even an answer to your own question, were one ever to happen
		{kind: eventAnswered, actorID: "dee", itemID: book, itemName: "book", question: "which?", answer: "red", askerID: "dee"},
	}
	for _, e := range events {
		e.listID = id
		got := told(t, db, e)
		for _, line := range got {
			if strings.HasPrefix(line, e.actorID+":") {
				t.Errorf("%s by %s: told themselves: %v", e.kind, e.actorID, got)
			}
		}
		if len(got) == 0 && e.askerID != e.actorID {
			t.Errorf("%s by %s: nobody told at all, so this proves nothing", e.kind, e.actorID)
		}
	}
}

// What's bought is for whoever runs the list: a giver who asked for everything still
// hears none of it, not even on a list with no surprise
func TestGiversNeverHearWhatsBought(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeEverything}, Items: []ItemInput{{Name: "book"}}})
	book := mustGet(t, db, id, "ann").Items[0].ID
	for _, who := range []string{"bo", "dee"} {
		if _, err := SetNotify(ctx, db, id, who, Notify{Bought: true, Added: true, Questions: true}); err != nil {
			t.Fatal(err)
		}
	}
	if got := told(t, db, event{kind: eventClaimed, listID: id, actorID: "dee", itemID: book, itemName: "book"}); strings.Join(got, "|") != "ann: dee is getting “book”" {
		t.Fatalf("claimed: %v", got)
	}
	if got := told(t, db, event{kind: eventGot, listID: id, actorID: "dee", itemName: "socks", count: 1}); strings.Join(got, "|") != "ann: dee got “socks”, which wasn't on the list" {
		t.Fatalf("got: %v", got)
	}
}

// A list whose day has passed tells nobody anything, whatever they've switched on
func TestEndedListsAreQuiet(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeEverything}, Items: []ItemInput{{Name: "book"}}})
	if _, err := SetNotify(ctx, db, id, "bo", Notify{Added: true, Questions: true}); err != nil {
		t.Fatal(err)
	}
	added := event{kind: eventAdded, listID: id, actorID: "ann", itemName: "kite", count: 1}
	if got := told(t, db, added); len(got) != 1 {
		t.Fatalf("before it ended: %v", got)
	}
	if _, err := db.ExecContext(ctx, `UPDATE wishlists SET occasion_date = '2000-01-01' WHERE id = ?`, id); err != nil {
		t.Fatal(err)
	}
	if got := told(t, db, added); len(got) != 0 {
		t.Fatalf("after it ended: %v", got)
	}
}

// What's picked as a list is made is what its maker hears; picking nothing is everything
func TestNotifyPickedAtMaking(t *testing.T) {
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeTaken},
		Notify: &Notify{Bought: false, Added: true, Questions: true}})
	if on := mustGet(t, db, id, "ann").Notify.On; on != (Notify{Questions: true}) {
		t.Fatalf("picked: %+v", on)
	}
	id = mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeTaken}})
	if on := mustGet(t, db, id, "ann").Notify.On; on != (Notify{Bought: true, Questions: true}) {
		t.Fatalf("not picked: %+v", on)
	}
	// All off stays off
	id = mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeTaken}, Notify: &Notify{}})
	if on := mustGet(t, db, id, "ann").Notify.On; on != (Notify{}) {
		t.Fatalf("all off: %+v", on)
	}
}
