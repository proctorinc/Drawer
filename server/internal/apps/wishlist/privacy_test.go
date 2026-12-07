package wishlist

import (
	"context"
	"database/sql"
	"errors"
	"testing"
)

// The surprise is the app's privacy promise. These go after every way round it found in
// an audit: each is a route someone could take to see what's kept from them.

// forDee is ann's list for dee, a friend of hers on here, with bo helping. Hidden from dee,
// or run with her (seeing nothing) when it isn't.
func forDee(t *testing.T, db *sql.DB, hidden bool) string {
	t.Helper()
	s := settings(KindSomeone, VisibleFriends)
	s.ForUserID, s.ForName, s.HiddenFromThem = "dee", "", hidden
	s.LinkShared = true
	return mustCreate(t, db, NewList{Settings: s, Admins: []string{"bo"}, AdminSees: AdminSees{"bo": SeeEverything},
		Items: []ItemInput{{Name: "book"}}})
}

// claimsSeen is how many of the list's things userID sees a claim on, and whether they see
// who made any of them
func claimsSeen(t *testing.T, db *sql.DB, id, userID string) (claims int, by bool) {
	t.Helper()
	for _, item := range mustGet(t, db, id, userID).Items {
		if item.Claim != nil {
			claims++
			by = by || (item.Claim.By != nil && item.Claim.By.ID != userID)
		}
	}
	return claims, by
}

// The person a list is hidden from never reaches it by any route
func TestHiddenFromThemEveryRoute(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := forDee(t, db, true)
	book := mustGet(t, db, id, "ann").Items[0].ID
	if err := ClaimItem(ctx, db, id, book, "bo"); err != nil {
		t.Fatal(err)
	}

	notFound := map[string]error{}
	_, notFound["get"] = Get(ctx, db, id, "dee")
	notFound["claim"] = ClaimItem(ctx, db, id, book, "dee")
	notFound["unclaim"] = Unclaim(ctx, db, id, book, "dee")
	notFound["add"] = AddItem(ctx, db, id, "dee", ItemInput{Name: "socks", Extra: true})
	notFound["add several"] = AddItems(ctx, db, id, "dee", []ItemInput{{Name: "socks"}})
	notFound["edit"] = EditItem(ctx, db, id, book, "dee", ItemInput{Name: "book"})
	notFound["remove"] = RemoveItem(ctx, db, id, book, "dee")
	notFound["ask"] = AskQuestion(ctx, db, id, book, "dee", "which one?")
	_, notFound["notify"] = SetNotify(ctx, db, id, "dee", Notify{Bought: true, Added: true, Questions: true})
	notFound["change"] = Change(ctx, db, id, "dee", Update{Settings: settings(KindMe, VisibleFriends)})
	notFound["delete"] = Delete(ctx, db, id, "dee")
	for route, err := range notFound {
		if !errors.Is(err, ErrNotFound) {
			t.Errorf("dee's %s on a list hidden from her: %v", route, err)
		}
	}
	if mine, err := Mine(ctx, db, "dee"); err != nil || len(mine) != 0 {
		t.Errorf("dee's own lists: %+v %v", mine, err)
	}
	if shared, err := Shared(ctx, db, "dee"); err != nil || len(shared) != 0 {
		t.Errorf("dee's shared lists: %+v %v", shared, err)
	}
	// Nor is she told anything about it, whatever happens on it
	for _, e := range []event{
		{kind: eventAdded, listID: id, actorID: "ann", itemName: "kite", count: 1},
		{kind: eventGot, listID: id, actorID: "cy", itemName: "socks", count: 1},
		{kind: eventClaimed, listID: id, actorID: "bo", itemID: book, itemName: "book"},
		{kind: eventAsked, listID: id, actorID: "cy", itemID: book, itemName: "book", question: "which?"},
		{kind: eventAnswered, listID: id, actorID: "ann", itemID: book, itemName: "book", question: "which?", answer: "red", askerID: "dee"},
	} {
		for _, n := range told(t, db, e) {
			if len(n) >= 4 && n[:4] == "dee:" {
				t.Errorf("dee told of %s: %s", e.kind, n)
			}
		}
	}
}

// Who it's for, and hiding it from them, are the maker's: nobody else running it gets the
// list to the person it's hidden from by changing what kind it is, or who it's for
func TestOnlyTheMakerChangesWhoItsFor(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := forDee(t, db, true)
	saved := mustGet(t, db, id, "ann").Settings

	tries := map[string]func(s *Settings){
		"unhide":                  func(s *Settings) { s.HiddenFromThem = false },
		"make it bo's own":        func(s *Settings) { s.Kind = KindMe },
		"make it for us with dee": func(s *Settings) { s.Kind = KindUs },
		"make it for a name":      func(s *Settings) { s.ForUserID, s.ForName = "", "Dee" },
		"make it for someone else": func(s *Settings) {
			s.ForUserID = "cy"
		},
	}
	for what, try := range tries {
		s := saved
		try(&s)
		if err := Change(ctx, db, id, "bo", Update{Settings: s, Admins: []string{}}); err == nil {
			t.Errorf("bo could %s", what)
		}
		if _, err := Get(ctx, db, id, "dee"); !errors.Is(err, ErrNotFound) {
			t.Fatalf("dee sees it after bo tried to %s: %v", what, err)
		}
	}
	// Anything else of it is still his to change
	s := saved
	s.Title = "Dee's 40th"
	if err := Change(ctx, db, id, "bo", Update{Settings: s, Admins: []string{}}); err != nil {
		t.Errorf("bo renaming it: %v", err)
	}
	if got := mustGet(t, db, id, "ann"); got.Title != "Dee's 40th" || !got.HiddenFromThem {
		t.Errorf("after bo renamed it: %+v", got.Settings)
	}
}

// Someone running a list for them, kept from what's bought, can't see it by changing the
// list's kind and picking for themselves (on a list for someone, that's the maker's to pick)
func TestNoSeeingMoreByChangingKind(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := forDee(t, db, false)
	book := mustGet(t, db, id, "ann").Items[0].ID
	if err := ClaimItem(ctx, db, id, book, "bo"); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, id, "dee"); got.Role != RoleAdmin || got.YouSee != SeeNothing {
		t.Fatalf("dee runs it seeing nothing: %s %s", got.Role, got.YouSee)
	}
	s := mustGet(t, db, id, "ann").Settings
	us := s
	us.Kind = KindUs
	if err := Change(ctx, db, id, "dee", Update{Settings: us, Admins: []string{"bo"}, AdminSees: AdminSees{"dee": SeeEverything}}); err == nil {
		t.Error("dee made ann's list for her into theirs")
	}
	// Nor by picking for herself with the kind left be
	if err := Change(ctx, db, id, "dee", Update{Settings: s, Admins: []string{"bo"}, AdminSees: AdminSees{"dee": SeeEverything}}); err != nil {
		t.Fatal(err)
	}
	if claims, _ := claimsSeen(t, db, id, "dee"); claims != 0 {
		t.Error("dee sees what's bought on ann's list for her")
	}
	if got := mustGet(t, db, id, "ann"); got.Kind != KindSomeone || got.AdminSees["dee"] != SeeNothing || got.AdminSees["ann"] != SeeEverything {
		t.Errorf("after dee's tries: %s %v", got.Kind, got.AdminSees)
	}
}

// Moving the day back ends a list early, and an ended list shows who got what: nobody
// gets to do that, so nobody's surprise is spoiled by it
func TestNoEndingItEarly(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	defer func(was func() string) { today = was }(today)
	today = func() string { return "2026-12-20" }
	id := forDee(t, db, false)
	book := mustGet(t, db, id, "ann").Items[0].ID
	if err := ClaimItem(ctx, db, id, book, "bo"); err != nil {
		t.Fatal(err)
	}
	s := mustGet(t, db, id, "ann").Settings
	for _, who := range []string{"dee", "bo", "ann"} {
		past := s
		past.Date = "2026-12-19"
		if err := Change(ctx, db, id, who, Update{Settings: past, Admins: []string{"bo"}}); err == nil {
			t.Errorf("%s moved the day back", who)
		}
	}
	if claims, _ := claimsSeen(t, db, id, "dee"); claims != 0 {
		t.Error("dee sees what's bought")
	}
	// Today, or later, is fine; so is no day at all
	for _, day := range []string{"2026-12-20", "2027-01-01", ""} {
		next := s
		next.Date = day
		if err := Change(ctx, db, id, "ann", Update{Settings: next, Admins: []string{"bo"}}); err != nil {
			t.Errorf("setting the day to %q: %v", day, err)
		}
	}
	// A list that's over keeps its day through other changes
	s.Date = "2026-12-24"
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"bo"}}); err != nil {
		t.Fatal(err)
	}
	today = func() string { return "2026-12-26" }
	s.Title = "Dee's Christmas"
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"bo"}}); err != nil {
		t.Errorf("renaming a list that's over: %v", err)
	}
}

// On anyone's own list each runner's surprise is theirs: others may keep more from them,
// never show them more
func TestOnlyYouSeeMoreOfYourOwn(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindUs, VisibleFriends), Admins: []string{"dee"},
		AdminSees: AdminSees{"ann": SeeNothing, "dee": SeeEverything}, Items: []ItemInput{{Name: "lamp"}}})
	lamp := mustGet(t, db, id, "ann").Items[0].ID
	if err := ClaimItem(ctx, db, id, lamp, "bo"); err != nil {
		t.Fatal(err)
	}
	s := mustGet(t, db, id, "ann").Settings

	// dee can't show ann
	if err := Change(ctx, db, id, "dee", Update{Settings: s, Admins: []string{"ann"}, AdminSees: AdminSees{"ann": SeeEverything}}); err != nil {
		t.Fatal(err)
	}
	if claims, _ := claimsSeen(t, db, id, "ann"); claims != 0 {
		t.Error("dee showed ann what's bought for her")
	}
	// but can keep more from herself, and ann can keep more from dee
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"dee"}, AdminSees: AdminSees{"dee": SeeTaken}}); err != nil {
		t.Fatal(err)
	}
	if claims, by := claimsSeen(t, db, id, "dee"); claims != 1 || by {
		t.Errorf("dee once ann kept who from her: %d claims, by %v", claims, by)
	}
	// and ann can let herself see
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"dee"}, AdminSees: AdminSees{"ann": SeeEverything}}); err != nil {
		t.Fatal(err)
	}
	if _, by := claimsSeen(t, db, id, "ann"); !by {
		t.Error("ann can't let herself see")
	}
	// Someone new to running it gets what whoever added them picked
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"dee", "bo"}, AdminSees: AdminSees{"bo": SeeEverything}}); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, id, "bo").YouSee; got != SeeEverything {
		t.Errorf("bo, new to it: %s", got)
	}
}

// A gift a friend posted as bought stays kept from whoever doesn't see everything, even
// once that friend runs the list too
func TestPostedGiftsStayHidden(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeNothing}, Items: []ItemInput{{Name: "book"}}})
	if err := AddItem(ctx, db, id, "bo", ItemInput{Name: "a scarf", Extra: true}); err != nil {
		t.Fatal(err)
	}
	s := mustGet(t, db, id, "ann").Settings
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"bo"}, AdminSees: AdminSees{"bo": SeeEverything}}); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, id, "ann").Items; len(got) != 1 || got[0].Name != "book" {
		t.Errorf("ann sees %+v", got)
	}
	var scarf int64
	for _, item := range mustGet(t, db, id, "bo").Items {
		if item.Name == "a scarf" {
			scarf = item.ID
		}
	}
	if scarf == 0 {
		t.Fatal("bo, seeing everything, lost his scarf")
	}
	for what, err := range map[string]error{
		"edit":   EditItem(ctx, db, id, scarf, "ann", ItemInput{Name: "a hat"}),
		"remove": RemoveItem(ctx, db, id, scarf, "ann"),
	} {
		if !errors.Is(err, ErrNotFound) {
			t.Errorf("ann's %s of bo's scarf: %v", what, err)
		}
	}
	if mine, err := Mine(ctx, db, "ann"); err != nil || len(mine) != 1 || mine[0].ItemCount != 1 {
		t.Errorf("ann's count: %+v %v", mine, err)
	}
	// bo still has it to take off
	if err := RemoveItem(ctx, db, id, scarf, "bo"); err != nil {
		t.Errorf("bo taking his scarf off: %v", err)
	}
}

// Nobody is told of something kept from them: not a question about it, nor that it's taken
func TestNoNoticesOfHiddenThings(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	// ann's list, a surprise to her (nothing) and to dee (just what's taken)
	id := mustCreate(t, db, NewList{Settings: settings(KindUs, VisibleFriends), Admins: []string{"dee"},
		AdminSees: AdminSees{"ann": SeeNothing, "dee": SeeTaken}, Items: []ItemInput{{Name: "book"}}})
	if _, err := SetNotify(ctx, db, id, "dee", Notify{Bought: true, Added: true, Questions: true}); err != nil {
		t.Fatal(err)
	}
	if err := AddItem(ctx, db, id, "bo", ItemInput{Name: "a scarf", Extra: true}); err != nil {
		t.Fatal(err)
	}
	var scarf int64
	for _, item := range mustGet(t, db, id, "bo").Items {
		if item.Extra {
			scarf = item.ID
		}
	}
	hidden, err := itemHidden(ctx, db, scarf)
	if err != nil || !hidden {
		t.Fatalf("the scarf hidden: %v %v", hidden, err)
	}
	// cy, bo's friend, asks about it: nobody running the list hears
	asked := event{kind: eventAsked, listID: id, actorID: "cy", itemID: scarf, itemName: "a scarf", question: "what colour?", hidden: true}
	if got := told(t, db, asked); len(got) != 0 {
		t.Errorf("asked about the scarf: %v", got)
	}
	// About the book, they do, without who asked
	book := mustGet(t, db, id, "ann").Items[0].ID
	if hidden, _ := itemHidden(ctx, db, book); hidden {
		t.Fatal("the book is hidden")
	}
	asked = event{kind: eventAsked, listID: id, actorID: "cy", itemID: book, itemName: "book", question: "which?"}
	if got := told(t, db, asked); len(got) != 2 {
		t.Errorf("asked about the book: %v", got)
	}
	// Something added by someone who no longer runs it is kept the same way
	claimed := event{kind: eventClaimed, listID: id, actorID: "bo", itemID: scarf, itemName: "a scarf", hidden: true}
	if got := told(t, db, claimed); len(got) != 0 {
		t.Errorf("claimed the scarf: %v", got)
	}
	claimed = event{kind: eventClaimed, listID: id, actorID: "bo", itemID: book, itemName: "book"}
	if got := told(t, db, claimed); len(got) != 1 || got[0] != "dee: “book” was taken" {
		t.Errorf("claimed the book: %v", got)
	}
}

// What each runner of a list sees of a claim, by kind and what they were set to see
func TestWhatEachRunnerSees(t *testing.T) {
	ctx := context.Background()
	for _, kind := range []string{KindMe, KindUs, KindSomeone} {
		for _, see := range []string{SeeNothing, SeeTaken, SeeEverything} {
			db := newDB(t)
			s := settings(kind, VisibleFriends)
			id := mustCreate(t, db, NewList{Settings: s, Admins: []string{"dee"},
				AdminSees: AdminSees{"ann": see, "dee": see}, Items: []ItemInput{{Name: "book"}}})
			if err := ClaimItem(ctx, db, id, mustGet(t, db, id, "ann").Items[0].ID, "bo"); err != nil {
				t.Fatal(err)
			}
			if err := AddItem(ctx, db, id, "bo", ItemInput{Name: "a scarf", Extra: true}); err != nil {
				t.Fatal(err)
			}
			for _, who := range []string{"ann", "dee"} {
				want := see
				if who == "ann" && kind == KindSomeone {
					want = SeeEverything // its maker always does
				}
				list := mustGet(t, db, id, who)
				claims, by := claimsSeen(t, db, id, who)
				extras := len(list.Items) - 1
				ok := map[string]bool{
					SeeNothing:    claims == 0 && !by && extras == 0,
					SeeTaken:      claims == 1 && !by && extras == 0,
					SeeEverything: claims == 2 && by && extras == 1,
				}[want]
				if !ok || list.YouSee != want {
					t.Errorf("%s list, set to %s: %s sees %d claims, by %v, %d extras, youSee %s", kind, see, who, claims, by, extras, list.YouSee)
				}
			}
			// Givers always see it all
			if got := mustGet(t, db, id, "bo"); len(got.Items) != 2 || got.Items[0].Claim == nil || got.Items[0].Claim.By == nil || got.Items[1].Claim == nil {
				t.Errorf("%s list: bo sees %+v", kind, got.Items)
			}
		}
	}
}
