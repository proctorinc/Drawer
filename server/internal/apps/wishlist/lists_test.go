package wishlist

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/db/dbtest"
	"errors"
	"testing"
)

// people: ann makes lists; bo is ann's friend, cy is bo's friend but not ann's, and dee is
// ann's other friend (her partner, say)
func newDB(t *testing.T) *sql.DB {
	t.Helper()
	db := dbtest.NewEventsDB(t)
	for _, id := range []string{"ann", "bo", "cy", "dee"} {
		dbtest.Exec(t, db, `INSERT INTO users (id, username, email) VALUES (?, ?, ?)`, id, id, id+"@example.com")
	}
	for _, pair := range [][2]string{{"ann", "bo"}, {"bo", "cy"}, {"ann", "dee"}} {
		dbtest.Exec(t, db, `INSERT INTO friendships (user1, user2, state, inviter_id) VALUES (?, ?, 'accepted', ?)`, pair[0], pair[1], pair[0])
	}
	return db
}

func settings(kind, visibility, adminsSee string) Settings {
	s := Settings{Kind: kind, Title: "Robin's birthday", Description: "  Turning 6 and into everything that rolls ", Visibility: visibility, AdminsSee: adminsSee}
	if kind == KindSomeone {
		s.ForName = "Robin"
	}
	return s
}

func mustCreate(t *testing.T, db *sql.DB, in NewList) string {
	t.Helper()
	id, err := Create(context.Background(), db, "ann", in)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func mustGet(t *testing.T, db *sql.DB, id, userID string) List {
	t.Helper()
	list, err := Get(context.Background(), db, id, userID)
	if err != nil {
		t.Fatalf("%s getting %s: %v", userID, id, err)
	}
	return list
}

func TestWhoCanSee(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	friends := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends, SeeNothing)})
	chosen := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleChosen, SeeNothing), Viewers: []string{"dee"}})
	link := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink, SeeNothing)})

	cases := []struct {
		list, user string
		sees       bool
	}{
		{friends, "ann", true}, {friends, "bo", true}, {friends, "cy", false},
		{chosen, "dee", true}, {chosen, "bo", false},
		{link, "cy", true},
	}
	for _, tc := range cases {
		_, err := Get(ctx, db, tc.list, tc.user)
		if tc.sees && err != nil {
			t.Errorf("%s should see %s: %v", tc.user, tc.list, err)
		}
		if !tc.sees && !errors.Is(err, ErrNotFound) {
			t.Errorf("%s shouldn't see %s, got %v", tc.user, tc.list, err)
		}
	}

	// Home: bo sees the friends and link lists (ann's his friend), not the chosen one
	shared, err := Shared(ctx, db, "bo")
	if err != nil {
		t.Fatal(err)
	}
	if len(shared) != 2 {
		t.Errorf("bo's shared lists: %d, want 2", len(shared))
	}
	// cy isn't ann's friend: the link list is on his home page because he opened its link
	// (above), and the friends-only one never is
	shared, err = Shared(ctx, db, "cy")
	if err != nil {
		t.Fatal(err)
	}
	if len(shared) != 1 || shared[0].ID != link {
		t.Errorf("cy's shared lists: %+v, want just the link list", shared)
	}
	// Ann opening her own list doesn't save it as shared with her
	if shared, _ := Shared(ctx, db, "ann"); len(shared) != 0 {
		t.Errorf("ann's shared lists: %d, want 0", len(shared))
	}
	if mine, _ := Mine(ctx, db, "ann"); len(mine) != 3 {
		t.Errorf("ann's lists: %d, want 3", len(mine))
	}
}

func TestOnlyFriendsCanBeAdded(t *testing.T) {
	db := newDB(t)
	_, err := Create(context.Background(), db, "ann", NewList{Settings: settings(KindUs, VisibleFriends, SeeNothing), Admins: []string{"cy"}})
	var bad InvalidError
	if !errors.As(err, &bad) {
		t.Errorf("adding a stranger as an admin: %v", err)
	}
}

// What the list's admins see of claims and suggestions, for each AdminsSee
func TestSurprise(t *testing.T) {
	ctx := context.Background()
	for _, tc := range []struct {
		adminsSee       string
		seesClaim       bool
		seesWho         bool
		seesSuggestions bool
		canClaim        bool
	}{
		{SeeNothing, false, false, false, false},
		{SeeTaken, true, false, false, false},
		{SeeEverything, true, true, true, true},
	} {
		t.Run(tc.adminsSee, func(t *testing.T) {
			db := newDB(t)
			id := mustCreate(t, db, NewList{
				Settings: settings(KindSomeone, VisibleFriends, tc.adminsSee),
				Admins:   []string{"dee"},
				Items:    []ItemInput{{Name: "bike", URL: "shop.example.com/bike"}, {Name: ""}},
			})
			if err := AddItem(ctx, db, id, "bo", ItemInput{Name: "helmet"}); err != nil {
				t.Fatal(err)
			}
			bo := mustGet(t, db, id, "bo")
			if len(bo.Items) != 2 || bo.Items[1].SuggestedBy == nil || !bo.Items[1].CanEdit || bo.Items[0].CanEdit {
				t.Fatalf("bo's view: %+v", bo.Items)
			}
			if bo.Items[0].URL != "https://shop.example.com/bike" {
				t.Errorf("link: %q", bo.Items[0].URL)
			}
			bike := bo.Items[0].ID
			if err := ClaimItem(ctx, db, id, bike, "bo"); err != nil {
				t.Fatal(err)
			}
			if err := MarkBought(ctx, db, id, bike, "bo", true); err != nil {
				t.Fatal(err)
			}
			if got := mustGet(t, db, id, "bo").Items[0].Claim; got == nil || !got.Mine || !got.Bought {
				t.Errorf("bo's claim: %+v", got)
			}

			for _, admin := range []string{"ann", "dee"} {
				list := mustGet(t, db, id, admin)
				if list.Role != RoleAdmin || list.CanClaim != tc.canClaim {
					t.Errorf("%s: role %s, canClaim %v", admin, list.Role, list.CanClaim)
				}
				if got := len(list.Items) == 2; got != tc.seesSuggestions {
					t.Errorf("%s sees %d items", admin, len(list.Items))
				}
				claim := list.Items[0].Claim
				if (claim != nil) != tc.seesClaim {
					t.Errorf("%s sees claim %+v", admin, claim)
				}
				if claim != nil && (claim.By != nil) != tc.seesWho {
					t.Errorf("%s sees who: %+v", admin, claim.By)
				}
				if claim != nil && !tc.seesWho && claim.Bought {
					t.Errorf("%s sees it's bought without seeing who", admin)
				}
			}

			// The admins can't claim their own gifts unless they see everything anyway
			err := ClaimItem(ctx, db, id, bike, "ann")
			if tc.canClaim && !errors.Is(err, ErrTaken) {
				t.Errorf("ann claiming a taken bike: %v", err)
			}
			if !tc.canClaim && !errors.Is(err, ErrForbidden) {
				t.Errorf("ann claiming in a surprise list: %v", err)
			}
			// Nor touch a suggestion kept from them
			helmet := mustGet(t, db, id, "bo").Items[1].ID
			err = RemoveItem(ctx, db, id, helmet, "ann")
			if !tc.seesSuggestions && !errors.Is(err, ErrNotFound) {
				t.Errorf("ann removing a hidden suggestion: %v", err)
			}
		})
	}
}

func TestClaims(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink, SeeNothing), Items: []ItemInput{{Name: "book"}}})
	book := mustGet(t, db, id, "bo").Items[0].ID

	if err := ClaimItem(ctx, db, id, book, "bo"); err != nil {
		t.Fatal(err)
	}
	if err := ClaimItem(ctx, db, id, book, "cy"); !errors.Is(err, ErrTaken) {
		t.Errorf("cy claiming bo's book: %v", err)
	}
	if err := Unclaim(ctx, db, id, book, "cy"); !errors.Is(err, ErrForbidden) {
		t.Errorf("cy letting go of bo's book: %v", err)
	}
	if err := MarkBought(ctx, db, id, book, "cy", true); !errors.Is(err, ErrForbidden) {
		t.Errorf("cy marking bo's book bought: %v", err)
	}
	if got := mustGet(t, db, id, "cy").Items[0].Claim; got == nil || got.Mine || got.By.ID != "bo" {
		t.Errorf("cy sees bo's claim as %+v", got)
	}
	if err := Unclaim(ctx, db, id, book, "bo"); err != nil {
		t.Fatal(err)
	}
	if err := ClaimItem(ctx, db, id, book, "cy"); err != nil {
		t.Errorf("cy claiming the book once bo let go: %v", err)
	}
	// Givers can't change the list's own things
	if err := EditItem(ctx, db, id, book, "cy", ItemInput{Name: "comic"}); !errors.Is(err, ErrForbidden) {
		t.Errorf("cy renaming the book: %v", err)
	}
}

func TestChangeKeepsTheMaker(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindUs, VisibleFriends, SeeNothing), Admins: []string{"dee"}})

	// dee, running it with ann, hands it to bo instead of ann; ann stays on it
	s := settings(KindUs, VisibleChosen, SeeTaken)
	if err := Change(ctx, db, id, "dee", Update{Settings: s, Admins: []string{}, Viewers: []string{}}); err != nil {
		t.Fatal(err)
	}
	list := mustGet(t, db, id, "ann")
	if list.Description != "Turning 6 and into everything that rolls" {
		t.Errorf("description: %q", list.Description)
	}
	if len(list.Admins) != 2 || list.Admins[0].ID != "ann" || list.AdminsSee != SeeTaken {
		t.Errorf("after dee's change: %+v", list)
	}
	if err := Change(ctx, db, id, "bo", Update{Settings: s}); !errors.Is(err, ErrNotFound) {
		t.Errorf("bo changing a list he can't see: %v", err)
	}
	// An admin's own claim, made while they saw everything, stays theirs to see and let go
	s.AdminsSee = SeeEverything
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"dee"}}); err != nil {
		t.Fatal(err)
	}
	if err := AddItem(ctx, db, id, "ann", ItemInput{Name: "lamp"}); err != nil {
		t.Fatal(err)
	}
	lamp := mustGet(t, db, id, "ann").Items[0].ID
	if err := ClaimItem(ctx, db, id, lamp, "ann"); err != nil {
		t.Fatal(err)
	}
	s.AdminsSee = SeeNothing
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"dee"}}); err != nil {
		t.Fatal(err)
	}
	if claim := mustGet(t, db, id, "ann").Items[0].Claim; claim == nil || !claim.Mine {
		t.Errorf("ann's own claim in a surprise list: %+v", claim)
	}
	if claim := mustGet(t, db, id, "dee").Items[0].Claim; claim != nil {
		t.Errorf("dee sees ann's claim in a surprise list: %+v", claim)
	}
	if err := Unclaim(ctx, db, id, lamp, "ann"); err != nil {
		t.Errorf("ann letting go of her lamp: %v", err)
	}

	if err := Delete(ctx, db, id, "dee"); err != nil {
		t.Fatal(err)
	}
	if _, err := Get(ctx, db, id, "ann"); !errors.Is(err, ErrNotFound) {
		t.Errorf("getting a deleted list: %v", err)
	}
}

// A giver can post a gift they got that wasn't on the list: it comes claimed and bought
// by them, the others see it, and in a surprise list the admins don't
func TestExtras(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink, SeeNothing)})
	if err := AddItem(ctx, db, id, "bo", ItemInput{Name: "a scarf", Extra: true}); err != nil {
		t.Fatal(err)
	}
	scarf := mustGet(t, db, id, "cy").Items[0]
	if !scarf.Extra || scarf.Claim == nil || scarf.Claim.By.ID != "bo" || !scarf.Claim.Bought {
		t.Errorf("cy sees bo's scarf as %+v (claim %+v)", scarf, scarf.Claim)
	}
	if err := ClaimItem(ctx, db, id, scarf.ID, "cy"); !errors.Is(err, ErrTaken) {
		t.Errorf("cy claiming bo's scarf: %v", err)
	}
	if err := Unclaim(ctx, db, id, scarf.ID, "bo"); !errors.Is(err, ErrForbidden) {
		t.Errorf("bo letting go of a gift he got: %v", err)
	}
	if items := mustGet(t, db, id, "ann").Items; len(items) != 0 {
		t.Errorf("ann sees %d items in her surprise list", len(items))
	}
	// Ann's own things are never extras, whatever's sent
	if err := AddItem(ctx, db, id, "ann", ItemInput{Name: "gloves", Extra: true}); err != nil {
		t.Fatal(err)
	}
	if items := mustGet(t, db, id, "bo").Items; len(items) != 2 || items[1].Extra || items[1].Claim != nil {
		t.Errorf("ann's gloves: %+v", items)
	}
}

// After its day a list has ended: givers can't claim or add, and it leaves their home page
func TestEnded(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	defer func(was func() string) { today = was }(today)
	today = func() string { return "2026-12-20" }

	s := settings(KindMe, VisibleFriends, SeeNothing)
	s.Date = "2026-12-25"
	id := mustCreate(t, db, NewList{Settings: s, Items: []ItemInput{{Name: "book"}}})
	forever := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends, SeeNothing)})

	today = func() string { return "2026-12-25" }
	if mustGet(t, db, id, "bo").Ended {
		t.Error("the list ended on its own day")
	}

	today = func() string { return "2026-12-26" }
	list := mustGet(t, db, id, "bo")
	if !list.Ended || mustGet(t, db, forever, "bo").Ended {
		t.Errorf("ended: %v, the one with no day: %v", list.Ended, mustGet(t, db, forever, "bo").Ended)
	}
	if err := ClaimItem(ctx, db, id, list.Items[0].ID, "bo"); !errors.Is(err, errEnded) {
		t.Errorf("claiming on an ended list: %v", err)
	}
	if err := AddItem(ctx, db, id, "bo", ItemInput{Name: "idea"}); !errors.Is(err, errEnded) {
		t.Errorf("suggesting on an ended list: %v", err)
	}
	// Ann can still tidy it up, and push its day back
	if err := AddItem(ctx, db, id, "ann", ItemInput{Name: "lamp"}); err != nil {
		t.Errorf("ann adding to her ended list: %v", err)
	}
	shared, _ := Shared(ctx, db, "bo")
	if len(shared) != 1 || shared[0].ID != forever {
		t.Errorf("bo's home: %+v, want only the list with no end", shared)
	}
	mine, _ := Mine(ctx, db, "ann")
	if len(mine) != 2 || !mine[0].Ended {
		t.Errorf("ann's lists: %+v", mine)
	}
}
