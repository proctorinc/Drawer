package wishlist

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/db/dbtest"
	"drawer-service-backend/internal/db/models"
	"errors"
	"strings"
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

func settings(kind, visibility string) Settings {
	s := Settings{Kind: kind, Title: "Robin's birthday", Description: "  Turning 6 and into everything that rolls ", Visibility: visibility}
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
	book := []ItemInput{{Name: "book"}}
	friends := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), Items: book})
	chosen := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleChosen), Viewers: []string{"dee"}, Items: book})
	link := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink), Items: book})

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

// No one: only the people running it see it, or whoever has its link once that's shared.
// It's kept as picked friends with nobody picked, and reads back as no one.
func TestVisibleNone(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	s := settings(KindMe, VisibleNone)
	id := mustCreate(t, db, NewList{Settings: s, Viewers: []string{"dee"}, Items: []ItemInput{{Name: "book"}}})
	if got := mustGet(t, db, id, "ann"); got.Visibility != VisibleNone || len(got.Viewers) != 0 {
		t.Errorf("as made: %q, viewers %+v", got.Visibility, got.Viewers)
	}
	if mine, _ := Mine(ctx, db, "ann"); len(mine) != 1 || mine[0].Visibility != VisibleNone {
		t.Errorf("ann's lists: %+v", mine)
	}
	for _, user := range []string{"bo", "dee"} {
		if _, err := Get(ctx, db, id, user); !errors.Is(err, ErrNotFound) {
			t.Errorf("%s opening a list no one sees: %v", user, err)
		}
		if shared, _ := Shared(ctx, db, user); len(shared) != 0 {
			t.Errorf("%s's shared lists: %+v", user, shared)
		}
	}

	// Its link shared: whoever has it gets in, and it's still no one
	s.LinkShared = true
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{}}); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, id, "bo"); got.Visibility != VisibleNone || !got.LinkShared {
		t.Errorf("with its link: %q, shared %v", got.Visibility, got.LinkShared)
	}
}

// Sharing the link is its own switch: a list just for picked friends can still go out by
// its link, and turning it off takes it back from whoever only had the link
func TestLinkShared(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	s := settings(KindMe, VisibleChosen)
	s.LinkShared = true
	id := mustCreate(t, db, NewList{Settings: s, Viewers: []string{"dee"}, Items: []ItemInput{{Name: "book"}}})
	if got := mustGet(t, db, id, "ann"); got.Visibility != VisibleChosen || !got.LinkShared {
		t.Errorf("as made: %q, shared %v", got.Visibility, got.LinkShared)
	}

	// bo is ann's friend but wasn't picked: not on his home page until he opens the link
	if shared, _ := Shared(ctx, db, "bo"); len(shared) != 0 {
		t.Errorf("bo's shared lists before the link: %+v", shared)
	}
	mustGet(t, db, id, "bo")
	mustGet(t, db, id, "cy")
	for _, user := range []string{"bo", "cy", "dee"} {
		if shared, _ := Shared(ctx, db, user); len(shared) != 1 {
			t.Errorf("%s's shared lists: %+v, want the list", user, shared)
		}
	}

	s.LinkShared = false
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{}, Viewers: []string{"dee"}}); err != nil {
		t.Fatal(err)
	}
	for _, user := range []string{"bo", "cy"} {
		if _, err := Get(ctx, db, id, user); !errors.Is(err, ErrNotFound) {
			t.Errorf("%s opening it with the link turned off: %v", user, err)
		}
	}
	mustGet(t, db, id, "dee")

	// A list saved as 'link' before the switch reads as friends', with its link shared
	dbtest.Exec(t, db, `UPDATE wishlists SET visibility = 'link', link_shared = 0 WHERE id = ?`, id)
	if got := mustGet(t, db, id, "cy"); got.Visibility != VisibleFriends || !got.LinkShared {
		t.Errorf("an older link list: %q, shared %v", got.Visibility, got.LinkShared)
	}
}

func TestOnlyFriendsCanBeAdded(t *testing.T) {
	db := newDB(t)
	_, err := Create(context.Background(), db, "ann", NewList{Settings: settings(KindUs, VisibleFriends), Admins: []string{"cy"}})
	var bad InvalidError
	if !errors.As(err, &bad) {
		t.Errorf("adding a stranger as an admin: %v", err)
	}
}

// What the list's admins see of claims and suggestions, for each answer. It's a list for
// someone, so the answer is what dee, running it with ann, sees: ann made it, and always sees
// everything.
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
				Settings:  settings(KindSomeone, VisibleFriends),
				Admins:    []string{"dee"},
				AdminSees: AdminSees{"dee": tc.adminsSee, "ann": SeeNothing},
				Items:     []ItemInput{{Name: "bike", URL: "shop.example.com/bike"}, {Name: ""}},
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
			if got := mustGet(t, db, id, "bo").Items[0].Claim; got == nil || !got.Mine {
				t.Errorf("bo's claim: %+v", got)
			}

			for _, admin := range []string{"ann", "dee"} {
				list := mustGet(t, db, id, admin)
				tc := tc
				if admin == "ann" {
					tc.seesClaim, tc.seesWho, tc.seesSuggestions, tc.canClaim = true, true, true, true
				}
				if want := map[bool]string{true: SeeEverything, false: tc.adminsSee}[admin == "ann"]; list.YouSee != want {
					t.Errorf("%s: youSee %s, want %s", admin, list.YouSee, want)
				}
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
			}

			// The other admins can't claim unless they see everything anyway; ann always can
			if err := ClaimItem(ctx, db, id, bike, "ann"); !errors.Is(err, ErrTaken) {
				t.Errorf("ann claiming a taken bike: %v", err)
			}
			err := ClaimItem(ctx, db, id, bike, "dee")
			if tc.canClaim && !errors.Is(err, ErrTaken) {
				t.Errorf("dee claiming a taken bike: %v", err)
			}
			if !tc.canClaim && !errors.Is(err, ErrForbidden) {
				t.Errorf("dee claiming in a surprise list: %v", err)
			}
			// Nor touch a suggestion kept from them
			helmet := mustGet(t, db, id, "bo").Items[1].ID
			err = RemoveItem(ctx, db, id, helmet, "dee")
			if !tc.seesSuggestions && !errors.Is(err, ErrNotFound) {
				t.Errorf("dee removing a hidden suggestion: %v", err)
			}

			// What dee sees is ann's to pick, not dee's
			if err := Change(ctx, db, id, "dee", Update{Settings: settings(KindSomeone, VisibleFriends), Admins: []string{}, AdminSees: AdminSees{"dee": SeeEverything}}); err != nil {
				t.Fatal(err)
			}
			if got := mustGet(t, db, id, "dee").AdminSees; got["dee"] != tc.adminsSee || got["ann"] != SeeEverything {
				t.Errorf("after dee's change, admins see %v", got)
			}
		})
	}
}

// Each admin sees their own amount: ann makes a list for dee, who runs it with her and bo.
// dee, who it's for, sees nothing; bo, shopping with ann, sees who's getting what.
func TestEachAdminSeesTheirOwn(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	s := settings(KindSomeone, VisibleFriends)
	s.ForUserID = "dee"
	id := mustCreate(t, db, NewList{
		Settings:  s,
		Admins:    []string{"bo"},
		AdminSees: AdminSees{"bo": SeeEverything},
		Items:     []ItemInput{{Name: "scarf"}, {Name: "tea"}},
	})
	legacy := func() (see string) {
		if err := db.QueryRow(`SELECT admins_see FROM wishlists WHERE id = ?`, id).Scan(&see); err != nil {
			t.Fatal(err)
		}
		return see
	}
	// dee was left out, so dee sees nothing; the code running before this sees the least
	if got := mustGet(t, db, id, "ann").AdminSees; got["dee"] != SeeNothing || got["bo"] != SeeEverything || got["ann"] != SeeEverything {
		t.Fatalf("admins see %v", got)
	}
	if got := legacy(); got != SeeNothing {
		t.Errorf("admins_see %s", got)
	}

	scarf := mustGet(t, db, id, "bo").Items[0].ID
	if err := ClaimItem(ctx, db, id, scarf, "bo"); err != nil {
		t.Fatalf("bo claiming: %v", err)
	}
	if err := AddItem(ctx, db, id, "cy", ItemInput{Name: "candle"}); err != nil {
		t.Fatal(err)
	}
	for user, want := range map[string]struct {
		youSee   string
		seesWho  bool
		items    int
		canClaim bool
	}{
		"ann": {SeeEverything, true, 3, true},
		"bo":  {SeeEverything, true, 3, true},
		"dee": {SeeNothing, false, 2, false},
	} {
		list := mustGet(t, db, id, user)
		if list.YouSee != want.youSee || list.CanClaim != want.canClaim || len(list.Items) != want.items {
			t.Errorf("%s: youSee %s, canClaim %v, %d items", user, list.YouSee, list.CanClaim, len(list.Items))
		}
		if seesWho := list.Items[0].Claim != nil && list.Items[0].Claim.By != nil; seesWho != want.seesWho {
			t.Errorf("%s sees the scarf's claim as %+v", user, list.Items[0].Claim)
		}
	}

	// A change that leaves someone out keeps what they saw; a newcomer sees nothing
	s.Title = "Dee's birthday"
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"bo"}, AdminSees: AdminSees{"dee": SeeTaken}}); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, id, "ann").AdminSees; got["dee"] != SeeTaken || got["bo"] != SeeEverything {
		t.Errorf("after ann's change, admins see %v", got)
	}
	if got := legacy(); got != SeeTaken {
		t.Errorf("admins_see %s", got)
	}
	// Only ann picks: dee can't let dee see it all, nor hide it from bo
	if err := Change(ctx, db, id, "dee", Update{Settings: s, Admins: []string{"bo"}, AdminSees: AdminSees{"dee": SeeEverything, "bo": SeeNothing}}); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, id, "ann").AdminSees; got["dee"] != SeeTaken || got["bo"] != SeeEverything {
		t.Errorf("after dee's change, admins see %v", got)
	}
	if err := Change(ctx, db, id, "ann", Update{Settings: s, AdminSees: AdminSees{"dee": "all of it"}}); err == nil {
		t.Error("a made-up answer was taken")
	}

	// Once it's ann's own list, what she saw as its maker doesn't carry over
	me := settings(KindMe, VisibleFriends)
	if err := Change(ctx, db, id, "ann", Update{Settings: me, Admins: []string{"bo"}}); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, id, "ann"); got.YouSee != SeeNothing || got.AdminSees["bo"] != SeeEverything {
		t.Errorf("as ann's own list: youSee %s, admins see %v", got.YouSee, got.AdminSees)
	}
}

// ann makes a list for dee and hides it from her: dee, a friend of ann's, can't open it or
// find it, and doesn't run it; bo, running it with ann, can't undo that
func TestHiddenFromThem(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	s := settings(KindSomeone, VisibleFriends)
	s.ForUserID = "dee"
	s.HiddenFromThem = true
	id := mustCreate(t, db, NewList{Settings: s, Admins: []string{"bo", "dee"}, AdminSees: AdminSees{"dee": SeeEverything}})

	list := mustGet(t, db, id, "ann")
	if !list.HiddenFromThem || list.ForUser == nil || list.ForUser.ID != "dee" || len(list.Admins) != 2 || list.AdminSees["dee"] != "" {
		t.Fatalf("as ann sees it: hidden %v, for %+v, admins %+v, sees %v", list.HiddenFromThem, list.ForUser, list.Admins, list.AdminSees)
	}
	if _, err := Get(ctx, db, id, "dee"); !errors.Is(err, ErrNotFound) {
		t.Errorf("dee opening a list hidden from her: %v", err)
	}
	if shared, err := Shared(ctx, db, "dee"); err != nil || len(shared) != 0 {
		t.Errorf("dee's shared lists: %+v, %v", shared, err)
	}
	if mine, err := Mine(ctx, db, "dee"); err != nil || len(mine) != 0 {
		t.Errorf("dee's own lists: %+v, %v", mine, err)
	}
	// cy, bo's friend, still sees it as a giver
	mustGet(t, db, id, "cy")

	// Not even with the link, or picked to see it
	s.Visibility = VisibleChosen
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"bo"}, Viewers: []string{"dee", "bo"}}); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, id, "ann").Viewers; len(got) != 1 || got[0].ID != "bo" {
		t.Errorf("viewers: %+v", got)
	}
	s.Visibility = VisibleLink
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"bo"}}); err != nil {
		t.Fatal(err)
	}
	if _, err := Get(ctx, db, id, "dee"); !errors.Is(err, ErrNotFound) {
		t.Errorf("dee opening it by its link: %v", err)
	}

	// It's ann's to undo, not bo's: he's told so, and nothing changes
	open := s
	open.HiddenFromThem = false
	if err := Change(ctx, db, id, "bo", Update{Settings: open, Admins: []string{}}); err == nil {
		t.Error("bo showed dee a list ann hid from her")
	}
	if _, err := Get(ctx, db, id, "dee"); !errors.Is(err, ErrNotFound) {
		t.Errorf("dee opening it after bo tried to show her: %v", err)
	}
	if err := Change(ctx, db, id, "ann", Update{Settings: open, Admins: []string{"bo"}}); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, id, "dee"); got.Role != RoleAdmin || got.YouSee != SeeNothing {
		t.Errorf("dee once it's shown to her: role %s, youSee %s", got.Role, got.YouSee)
	}

	// Nobody hides a list from themselves
	self := settings(KindSomeone, VisibleFriends)
	self.ForUserID, self.HiddenFromThem = "ann", true
	if _, err := Create(ctx, db, "ann", NewList{Settings: self}); err == nil {
		t.Error("ann hid a list from herself")
	}
}

func TestClaims(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink), Items: []ItemInput{{Name: "book"}}})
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
	id := mustCreate(t, db, NewList{Settings: settings(KindUs, VisibleFriends), Admins: []string{"dee"}})

	// dee, running it with ann, hands it to bo instead of ann; ann stays on it
	s := settings(KindUs, VisibleChosen)
	taken := AdminSees{"ann": SeeTaken, "dee": SeeTaken}
	if err := Change(ctx, db, id, "dee", Update{Settings: s, Admins: []string{}, Viewers: []string{}, AdminSees: taken}); err != nil {
		t.Fatal(err)
	}
	list := mustGet(t, db, id, "ann")
	if list.Description != "Turning 6 and into everything that rolls" {
		t.Errorf("description: %q", list.Description)
	}
	// dee picks her own; ann's is ann's to turn up
	if len(list.Admins) != 2 || list.Admins[0].ID != "ann" || list.AdminSees["ann"] != SeeNothing || list.AdminSees["dee"] != SeeTaken {
		t.Errorf("after dee's change: %+v", list)
	}
	if err := Change(ctx, db, id, "bo", Update{Settings: s}); !errors.Is(err, ErrNotFound) {
		t.Errorf("bo changing a list he can't see: %v", err)
	}
	// An admin's own claim, made while they saw everything, stays theirs to see and let go
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"dee"}, AdminSees: AdminSees{"ann": SeeEverything, "dee": SeeEverything}}); err != nil {
		t.Fatal(err)
	}
	if err := AddItem(ctx, db, id, "ann", ItemInput{Name: "lamp"}); err != nil {
		t.Fatal(err)
	}
	lamp := mustGet(t, db, id, "ann").Items[0].ID
	if err := ClaimItem(ctx, db, id, lamp, "ann"); err != nil {
		t.Fatal(err)
	}
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{"dee"}, AdminSees: AdminSees{"ann": SeeNothing, "dee": SeeNothing}}); err != nil {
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
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink)})
	if err := AddItem(ctx, db, id, "bo", ItemInput{Name: "a scarf", Extra: true}); err != nil {
		t.Fatal(err)
	}
	scarf := mustGet(t, db, id, "cy").Items[0]
	if !scarf.Extra || scarf.Claim == nil || scarf.Claim.By.ID != "bo" {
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

	s := settings(KindMe, VisibleFriends)
	s.Date = "2026-12-25"
	id := mustCreate(t, db, NewList{Settings: s, Items: []ItemInput{{Name: "book"}}})
	forever := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), Items: []ItemInput{{Name: "lamp"}}})
	if err := ClaimItem(ctx, db, id, mustGet(t, db, id, "bo").Items[0].ID, "bo"); err != nil {
		t.Fatal(err)
	}

	today = func() string { return "2026-12-25" }
	if mustGet(t, db, id, "bo").Ended {
		t.Error("the list ended on its own day")
	}
	if claim := mustGet(t, db, id, "ann").Items[0].Claim; claim != nil {
		t.Errorf("ann sees bo's claim before her list is over: %+v", claim)
	}

	today = func() string { return "2026-12-26" }
	list := mustGet(t, db, id, "bo")
	if !list.Ended || mustGet(t, db, forever, "bo").Ended {
		t.Errorf("ended: %v, the one with no day: %v", list.Ended, mustGet(t, db, forever, "bo").Ended)
	}
	// Once it's over, ann finds out who got her what; she still can't claim her own gifts
	ann := mustGet(t, db, id, "ann")
	if claim := ann.Items[0].Claim; claim == nil || claim.By == nil || claim.By.ID != "bo" || ann.YouSee != SeeEverything {
		t.Errorf("ann after her list ended: claim %+v, youSee %s", claim, ann.YouSee)
	}
	if ann.CanClaim {
		t.Error("ann can claim on her own ended surprise list")
	}
	if err := ClaimItem(ctx, db, id, list.Items[0].ID, "dee"); !errors.Is(err, errEnded) {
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

// A list for a friend: they run it with its maker, it wears their face, and what they see of
// the claims is what the maker picked
func TestForAFriend(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	s := settings(KindSomeone, VisibleFriends)
	s.ForName, s.ForUserID = "Dee", "dee"
	id := mustCreate(t, db, NewList{Settings: s, Items: []ItemInput{{Name: "scarf"}}})

	dee := mustGet(t, db, id, "dee")
	if dee.Role != RoleAdmin || dee.ForUser == nil || dee.ForUser.ID != "dee" || dee.YouSee != SeeNothing {
		t.Fatalf("dee's view of her list: role %s, forUser %+v, youSee %s", dee.Role, dee.ForUser, dee.YouSee)
	}
	if mine, _ := Mine(ctx, db, "dee"); len(mine) != 1 || mine[0].ForUser == nil || mine[0].ForUser.ID != "dee" {
		t.Errorf("dee's lists: %+v", mine)
	}
	scarf := dee.Items[0].ID
	if err := ClaimItem(ctx, db, id, scarf, "bo"); err != nil {
		t.Fatal(err)
	}
	if claim := mustGet(t, db, id, "dee").Items[0].Claim; claim != nil {
		t.Errorf("dee sees bo's claim: %+v", claim)
	}
	if claim := mustGet(t, db, id, "ann").Items[0].Claim; claim == nil || claim.By == nil || claim.By.ID != "bo" {
		t.Errorf("ann should see bo's claim: %+v", claim)
	}

	// Not for a friend any more: the name stays, the face and dee go
	s.ForUserID = ""
	if err := Change(ctx, db, id, "ann", Update{Settings: s, Admins: []string{}}); err != nil {
		t.Fatal(err)
	}
	ann := mustGet(t, db, id, "ann")
	if ann.ForUser != nil || len(ann.Admins) != 1 || ann.ForName != "Dee" {
		t.Errorf("after unpicking dee: forUser %+v, admins %+v", ann.ForUser, ann.Admins)
	}
	// Only friends can be who it's for
	s.ForUserID = "cy"
	if err := Change(ctx, db, id, "ann", Update{Settings: s}); err == nil {
		t.Error("ann made it for cy, who isn't her friend")
	}
	// Other kinds aren't for anyone
	s = settings(KindMe, VisibleFriends)
	s.ForUserID = "dee"
	if mine := mustGet(t, db, mustCreate(t, db, NewList{Settings: s}), "ann"); mine.ForUser != nil || len(mine.Admins) != 1 {
		t.Errorf("a list of her own for dee: %+v", mine)
	}
}

// A list for a friend links them and never keeps their name: it goes by their name as it
// is now, their username until they give one, in the list and on the home page
func TestForAFriendByName(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	s := settings(KindSomeone, VisibleFriends)
	s.ForName, s.ForUserID = "dee", "dee"
	id := mustCreate(t, db, NewList{Settings: s})
	var kept string
	if err := db.QueryRowContext(ctx, `SELECT for_name FROM wishlists WHERE id = ?`, id).Scan(&kept); err != nil || kept != "" {
		t.Errorf("kept dee's name %q (%v)", kept, err)
	}
	// Linking is enough to say who it's for
	s.ForName = ""
	mustCreate(t, db, NewList{Settings: s})
	if got := mustGet(t, db, id, "ann").ForName; got != "dee" {
		t.Errorf("before dee gives her name: %q", got)
	}
	if _, err := db.ExecContext(ctx, `UPDATE users SET full_name = 'Dee Lane' WHERE id = 'dee'`); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, id, "ann").ForName; got != "Dee" {
		t.Errorf("the list calls dee %q", got)
	}
	if mine, _ := Mine(ctx, db, "ann"); len(mine) != 2 || mine[0].ForName != "Dee" || mine[1].ForName != "Dee" {
		t.Errorf("ann's home page: %+v", mine)
	}
}

// A list for "us" names its other half: a friend, who runs it with its maker, or just a name
func TestUsWithSomeone(t *testing.T) {
	db := newDB(t)
	s := settings(KindUs, VisibleFriends)
	s.ForName, s.ForUserID = "Dee", "dee"
	withDee := mustGet(t, db, mustCreate(t, db, NewList{Settings: s}), "ann")
	if withDee.ForUser == nil || withDee.ForUser.ID != "dee" || len(withDee.Admins) != 2 || withDee.ForName != "dee" {
		t.Errorf("us with dee: forUser %+v, admins %+v, forName %q", withDee.ForUser, withDee.Admins, withDee.ForName)
	}
	s.ForName, s.ForUserID = "Sam", ""
	withSam := mustGet(t, db, mustCreate(t, db, NewList{Settings: s}), "ann")
	if withSam.ForUser != nil || len(withSam.Admins) != 1 || withSam.ForName != "Sam" {
		t.Errorf("us with sam: forUser %+v, admins %+v, forName %q", withSam.ForUser, withSam.Admins, withSam.ForName)
	}
	// Naming nobody is still fine, as lists made before could
	s.ForName = ""
	mustCreate(t, db, NewList{Settings: s})
}

// Claiming a thing is buying it: there's no claimed-but-not-bought, in the app or the database
func TestClaimIsBought(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink)})
	for _, name := range []string{"a book", "a lamp"} {
		if err := AddItem(ctx, db, id, "ann", ItemInput{Name: name}); err != nil {
			t.Fatal(err)
		}
	}
	items := mustGet(t, db, id, "bo").Items
	book, lamp := items[0].ID, items[1].ID
	if err := ClaimItem(ctx, db, id, book, "bo"); err != nil {
		t.Fatal(err)
	}
	// Even a write that tries to leave it claimed but not bought comes out bought
	if _, err := db.ExecContext(ctx, `UPDATE wishlist_items SET claimed_by = 'cy', claimed_at = CURRENT_TIMESTAMP WHERE id = ?`, lamp); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, `UPDATE wishlist_items SET bought_at = NULL WHERE id = ?`, book); err != nil {
		t.Fatal(err)
	}
	var limbo int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM wishlist_items WHERE claimed_by IS NOT NULL AND bought_at IS NULL`).Scan(&limbo); err != nil {
		t.Fatal(err)
	}
	if limbo != 0 {
		t.Errorf("%d things claimed but not bought", limbo)
	}
	// Letting go clears both
	if err := Unclaim(ctx, db, id, book, "bo"); err != nil {
		t.Fatal(err)
	}
	var bought sql.NullTime
	if err := db.QueryRowContext(ctx, `SELECT bought_at FROM wishlist_items WHERE id = ?`, book).Scan(&bought); err != nil {
		t.Fatal(err)
	}
	if bought.Valid {
		t.Errorf("the book's still bought after bo let go")
	}
}

func TestQuantity(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink),
		Items: []ItemInput{{Name: "socks", Quantity: 3}, {Name: "book"}}})
	items := mustGet(t, db, id, "bo").Items
	if items[0].Quantity != 3 || items[1].Quantity != 1 {
		t.Fatalf("quantities %d, %d; want 3, 1", items[0].Quantity, items[1].Quantity)
	}
	if err := EditItem(ctx, db, id, items[1].ID, "ann", ItemInput{Name: "book", Quantity: 2}); err != nil {
		t.Fatal(err)
	}
	if q := mustGet(t, db, id, "bo").Items[1].Quantity; q != 2 {
		t.Errorf("after the change, %d books; want 2", q)
	}
	for _, q := range []int{-1, maxQuantity + 1} {
		if err := AddItem(ctx, db, id, "ann", ItemInput{Name: "lamp", Quantity: q}); err == nil {
			t.Errorf("asking for %d lamps went through", q)
		}
	}
}

// Showing a thing's drawing instead of its picture keeps the picture, to swap back to
func TestDrawn(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	pic := "https://example.com/lamp.jpg"
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink),
		Items: []ItemInput{{Name: "lamp", Image: pic, Drawn: true}}})
	item := mustGet(t, db, id, "bo").Items[0]
	if !item.Drawn || item.Image != pic {
		t.Fatalf("added drawn: drawn %v, image %q; want true, %q", item.Drawn, item.Image, pic)
	}
	if err := EditItem(ctx, db, id, item.ID, "ann", ItemInput{Name: "lamp", Image: pic}); err != nil {
		t.Fatal(err)
	}
	item = mustGet(t, db, id, "bo").Items[0]
	if item.Drawn || item.Image != pic {
		t.Errorf("swapped back: drawn %v, image %q; want false, %q", item.Drawn, item.Image, pic)
	}
}

func TestDetails(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink),
		Items: []ItemInput{{Name: "wool sweater", Details: map[string]string{"size": " M ", "color": "", "fit": "relaxed"}}, {Name: "book"}}})
	items := mustGet(t, db, id, "ann").Items
	// A blank answer is a skipped question: its runners see it was skipped, givers don't
	if d := items[0].Details; len(d) != 3 || d["size"] != "M" || d["fit"] != "relaxed" || d["color"] != "" {
		t.Errorf("sweater's details to its maker %v", d)
	}
	bo := mustGet(t, db, id, "bo").Items[0].Details
	if _, ok := bo["color"]; ok || len(bo) != 2 {
		t.Errorf("sweater's details to a giver %v", bo)
	}
	if d := items[1].Details; d == nil || len(d) != 0 {
		t.Errorf("book's details %v; want none, not nil", d)
	}
	if err := EditItem(ctx, db, id, items[0].ID, "ann", ItemInput{Name: "wool sweater", Details: map[string]string{"size": "L"}}); err != nil {
		t.Fatal(err)
	}
	if d := mustGet(t, db, id, "bo").Items[0].Details; len(d) != 1 || d["size"] != "L" {
		t.Errorf("after the change, details %v", d)
	}
	for _, bad := range []map[string]string{
		{"Size!": "M"},
		{"size": strings.Repeat("x", maxDetailAnswer+1)},
	} {
		if err := AddItem(ctx, db, id, "ann", ItemInput{Name: "lamp", Details: bad}); err == nil {
			t.Errorf("details %v went through", bad)
		}
	}
}

// addIdea puts in a giver's idea for the list, as givers could before they only posted
// what they'd bought: those ideas are still there to take on or clear
func addIdea(t *testing.T, db *sql.DB, listID, userID, name string) {
	t.Helper()
	if err := insertItem(context.Background(), db, listID, userID, ItemInput{Name: name, Quantity: 1}); err != nil {
		t.Fatal(err)
	}
}

// An admin who sees givers' ideas can take one on as the list's own; nobody else can, and
// an extra or a hidden idea can't be taken on
func TestAcceptSuggestion(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink), AdminSees: AdminSees{"ann": SeeEverything}})
	addIdea(t, db, id, "bo", "a kite")
	if err := AddItem(ctx, db, id, "cy", ItemInput{Name: "a scarf", Extra: true}); err != nil {
		t.Fatal(err)
	}
	items := mustGet(t, db, id, "ann").Items
	kite, scarf := items[0].ID, items[1].ID
	if err := ClaimItem(ctx, db, id, kite, "cy"); err != nil {
		t.Fatal(err)
	}

	if err := AcceptSuggestion(ctx, db, id, kite, "bo"); !errors.Is(err, ErrForbidden) {
		t.Errorf("bo taking on his own idea: %v", err)
	}
	if err := AcceptSuggestion(ctx, db, id, scarf, "ann"); !errors.Is(err, ErrForbidden) {
		t.Errorf("ann taking on cy's extra: %v", err)
	}
	if err := AcceptSuggestion(ctx, db, id, kite, "ann"); err != nil {
		t.Fatal(err)
	}
	got := mustGet(t, db, id, "bo").Items[0]
	if got.SuggestedBy != nil || got.CanEdit {
		t.Errorf("the kite, taken on by ann, as bo sees it: %+v", got)
	}
	if got.IdeaFrom == nil || got.IdeaFrom.ID != "bo" {
		t.Errorf("credit for the kite after ann took it on: %+v", got.IdeaFrom)
	}
	if got.Claim == nil || got.Claim.By.ID != "cy" {
		t.Errorf("cy's claim on the kite after ann took it on: %+v", got.Claim)
	}
	if err := AcceptSuggestion(ctx, db, id, kite, "ann"); !errors.Is(err, ErrForbidden) {
		t.Errorf("taking on what's already the list's own: %v", err)
	}

	// In a surprise list the admins don't see ideas, so there's none to take on
	hidden := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink)})
	addIdea(t, db, hidden, "bo", "a drum")
	drum := mustGet(t, db, hidden, "bo").Items[0].ID
	if err := AcceptSuggestion(ctx, db, hidden, drum, "ann"); !errors.Is(err, ErrNotFound) {
		t.Errorf("ann taking on an idea kept from her: %v", err)
	}
}

// Whatever a giver adds, one at a time or pasted, is a gift they already got off the
// list, claimed by them: never an idea. Ann's own adds are never extras. A surprise keeps
// them from ann; with nothing a surprise, she sees them.
func TestGiversPostBought(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends)})
	if err := AddItem(ctx, db, id, "bo", ItemInput{Name: "a kite"}); err != nil {
		t.Fatal(err)
	}
	if err := AddItems(ctx, db, id, "bo", []ItemInput{{Name: "a drum", Extra: true}, {Name: "a hat"}}); err != nil {
		t.Fatal(err)
	}
	if err := AddItem(ctx, db, id, "ann", ItemInput{Name: "socks", Extra: true}); err != nil {
		t.Fatal(err)
	}
	items := mustGet(t, db, id, "bo").Items
	if len(items) != 4 {
		t.Fatalf("bo sees %d things, not 4", len(items))
	}
	for _, it := range items {
		mine := it.Name != "socks"
		if it.Extra != mine {
			t.Errorf("%s: extra %v", it.Name, it.Extra)
		}
		if mine && (it.Claim == nil || !it.Claim.Mine) {
			t.Errorf("%s isn't claimed by bo: %+v", it.Name, it.Claim)
		}
	}
	if n := len(mustGet(t, db, id, "ann").Items); n != 1 {
		t.Errorf("ann, with it a surprise, sees %d things, not just her socks", n)
	}

	open := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeEverything}})
	if err := AddItem(ctx, db, open, "bo", ItemInput{Name: "a kite"}); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, open, "ann").Items; len(got) != 1 || !got[0].Extra {
		t.Errorf("ann, with nothing a surprise, sees %+v", got)
	}
}

// A list just made, with nothing on it yet, isn't on friends' home pages until whoever runs
// it adds something: not a friend's idea, and not a gift got off the list
func TestEmptyListWaits(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends)})
	sharedWithBo := func() int {
		t.Helper()
		shared, err := Shared(ctx, db, "bo")
		if err != nil {
			t.Fatal(err)
		}
		return len(shared)
	}
	if n := sharedWithBo(); n != 0 {
		t.Errorf("bo sees ann's empty list: %d shared", n)
	}
	// Its link still opens it
	mustGet(t, db, id, "bo")
	if err := AddItem(ctx, db, id, "bo", ItemInput{Name: "an idea"}); err != nil {
		t.Fatal(err)
	}
	if err := AddItem(ctx, db, id, "bo", ItemInput{Name: "a gift", Extra: true}); err != nil {
		t.Fatal(err)
	}
	if n := sharedWithBo(); n != 0 {
		t.Errorf("a friend's idea and gift put ann's list on bo's home: %d shared", n)
	}
	if err := AddItem(ctx, db, id, "ann", ItemInput{Name: "socks"}); err != nil {
		t.Fatal(err)
	}
	if n := sharedWithBo(); n != 1 {
		t.Errorf("bo's shared lists once ann adds something: %d, want 1", n)
	}
}

func TestForWhom(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	us := mustCreate(t, db, NewList{Settings: settings(KindUs, VisibleLink), Admins: []string{"dee"},
		Items: []ItemInput{{Name: "tent", ForWhom: "dee"}}})
	// The walkthrough doesn't ask whose each thing is
	if got := mustGet(t, db, us, "bo").Items[0].ForWhom; got != "" {
		t.Errorf("tent from the walkthrough is for %q; want no one in particular", got)
	}
	if err := AddItem(ctx, db, us, "ann", ItemInput{Name: "ring", ForWhom: "dee"}); err != nil {
		t.Fatal(err)
	}
	if err := AddItems(ctx, db, us, "ann", []ItemInput{{Name: "watch", ForWhom: "ann"}}); err != nil {
		t.Fatal(err)
	}
	items := mustGet(t, db, us, "bo").Items
	if items[1].ForWhom != "dee" || items[2].ForWhom != "ann" {
		t.Errorf("ring for %q, watch for %q; want dee, ann", items[1].ForWhom, items[2].ForWhom)
	}
	if err := EditItem(ctx, db, us, items[1].ID, "dee", ItemInput{Name: "ring"}); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, us, "bo").Items[1].ForWhom; got != "" {
		t.Errorf("after clearing it, ring for %q", got)
	}
	// Only the people the list is for
	for _, bad := range []string{"bo", ForNamed} {
		if err := AddItem(ctx, db, us, "ann", ItemInput{Name: "lamp", ForWhom: bad}); err == nil {
			t.Errorf("a thing for %q went through", bad)
		}
	}

	// The other half named but not on here
	s := settings(KindUs, VisibleLink)
	s.ForName = "Sam"
	named := mustCreate(t, db, NewList{Settings: s})
	if err := AddItem(ctx, db, named, "ann", ItemInput{Name: "kite", ForWhom: ForNamed}); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, named, "bo").Items[0].ForWhom; got != ForNamed {
		t.Errorf("kite for %q; want %q", got, ForNamed)
	}

	// A list for one person has no one to pick
	me := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink), Admins: []string{"dee"}})
	if err := AddItem(ctx, db, me, "ann", ItemInput{Name: "lamp", ForWhom: "ann"}); err == nil {
		t.Error("a thing for someone on a list for me went through")
	}

	// Once they've left, it's for no one in particular
	dbtest.Exec(t, db, `DELETE FROM wishlist_admins WHERE wishlist_id = ? AND user_id = 'dee'`, us)
	dbtest.Exec(t, db, `UPDATE wishlist_items SET for_whom = 'dee' WHERE wishlist_id = ?`, us)
	if got := mustGet(t, db, us, "bo").Items[0].ForWhom; got != "" {
		t.Errorf("a thing for someone who left is for %q", got)
	}
}

// A list left untitled is named for whose it is, from names as they are now
func TestTitleOf(t *testing.T) {
	ann := models.User{ID: "ann", Username: "ann_l", FullName: "Ann Lee"}
	don := models.User{ID: "don", Username: "don_p", FullName: "Pa Proctor"}
	james := models.User{ID: "james", Username: "jj"}
	cases := []struct {
		title, kind, forName, forUserID string
		admins                          []models.User
		viewer, want                    string
	}{
		{"Birthday!", KindMe, "", "", []models.User{ann}, "bo", "Birthday!"},
		{"", KindMe, "", "", []models.User{ann}, "ann", "My wishlist"},
		{"", KindMe, "", "", []models.User{ann}, "bo", "Ann's wishlist"},
		{"", KindMe, "", "", []models.User{james}, "bo", "jj's wishlist"},
		{"", KindSomeone, "Pa", "don", []models.User{ann, don}, "ann", "Pa's wishlist"},
		{"", KindSomeone, "James", "", []models.User{ann}, "bo", "James' wishlist"},
		{"", KindUs, "", "", []models.User{ann, don}, "don", "Our wishlist"},
		{"", KindUs, "", "", []models.User{ann, don}, "bo", "Ann & Pa's wishlist"},
		{"", KindUs, "Sam", "", []models.User{ann}, "bo", "Ann & Sam's wishlist"},
	}
	for _, c := range cases {
		if got := titleOf(c.title, c.kind, c.forName, c.forUserID, c.admins, c.viewer); got != c.want {
			t.Errorf("titleOf(%q, %s, %q, to %s) = %q, want %q", c.title, c.kind, c.forName, c.viewer, got, c.want)
		}
	}
}

// "I got some": a giver gets one kind of a thing and leaves it open for the others
func TestGetSome(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleLink), Items: []ItemInput{
		{Name: "coffee beans", URL: "https://example.com/beans", Image: "https://example.com/beans.jpg"},
		{Name: "socks"},
	}})
	items := mustGet(t, db, id, "bo").Items
	beans, socks := items[0], items[1]

	if _, err := GetSome(ctx, db, id, beans.ID, "bo", "  dark roast, Blue Bottle "); err != nil {
		t.Fatal(err)
	}
	if _, err := GetSome(ctx, db, id, beans.ID, "cy", ""); err != nil {
		t.Fatal(err)
	}
	// Someone can still take the rest
	if err := ClaimItem(ctx, db, id, beans.ID, "dee"); err != nil {
		t.Errorf("dee taking the beans after others got some: %v", err)
	}
	if _, err := GetSome(ctx, db, id, beans.ID, "bo", ""); !errors.Is(err, ErrTaken) {
		t.Errorf("bo getting some of beans dee's getting: %v", err)
	}
	// Getting it yourself, you can turn that into some of it, leaving it open
	if err := ClaimItem(ctx, db, id, socks.ID, "cy"); err != nil {
		t.Fatal(err)
	}
	if _, err := GetSome(ctx, db, id, socks.ID, "cy", "wool ones"); err != nil {
		t.Errorf("cy leaving her socks open: %v", err)
	}

	list := mustGet(t, db, id, "dee")
	if len(list.Items) != 5 {
		t.Fatalf("dee sees %d items, want 5", len(list.Items))
	}
	if list.Items[1].Claim != nil {
		t.Errorf("the socks are still claimed: %+v", list.Items[1].Claim)
	}
	got := list.Items[2:]
	want := []struct {
		name, by, url string
		of            int64
	}{
		{"dark roast, Blue Bottle", "bo", "", beans.ID},
		{"coffee beans", "cy", "https://example.com/beans", beans.ID},
		{"wool ones", "cy", "", socks.ID},
	}
	for i, w := range want {
		g := got[i]
		if g.Name != w.name || !g.Extra || g.OfItem == nil || *g.OfItem != w.of || g.Claim == nil || g.Claim.By.ID != w.by || g.URL != w.url {
			t.Errorf("got-some %d: %+v (claim %+v), want %+v", i, g, g.Claim, w)
		}
	}
	if got[0].Image != "https://example.com/beans.jpg" {
		t.Errorf("a kind of beans keeps the beans' picture: %q", got[0].Image)
	}
	// A got-some can't itself be got some of
	if _, err := GetSome(ctx, db, id, got[0].ID, "dee", ""); !errors.Is(err, ErrForbidden) {
		t.Errorf("getting some of a got-some: %v", err)
	}
	// Kept from ann like any gift posted on her surprise list
	if items := mustGet(t, db, id, "ann").Items; len(items) != 2 {
		t.Errorf("ann sees %d items on her surprise list, want her own 2", len(items))
	}
	// Bo takes his back as he would any gift he posted
	if err := RemoveItem(ctx, db, id, got[0].ID, "bo"); err != nil {
		t.Errorf("bo taking back his beans: %v", err)
	}
}
