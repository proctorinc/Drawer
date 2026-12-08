package wishlist

import (
	"context"
	"crypto/rand"
	"database/sql"
	"drawer-service-backend/internal/db/models"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// Who a list is for (src/wish/types.ts ListKind)
const (
	// KindMe is the maker's own list: they're the one getting the gifts
	KindMe = "me"
	// KindSomeone is a list the makers run for someone they shop for, like a kid
	KindSomeone = "someone"
	// KindUs is the makers' list together, like a couple's
	KindUs = "us"
)

// Which of its admins' friends see a list, on their home pages and by its link
// (src/wish/types.ts Visibility). Anyone else sees it only when its link is shared
// (Settings.LinkShared).
const (
	// VisibleFriends is any friend of any of the list's admins
	VisibleFriends = "friends"
	// VisibleChosen is just the people the admins picked
	VisibleChosen = "chosen"
	// VisibleNone is none of them: only the people running it, and whoever has its link
	// if it's shared. It's kept as VisibleChosen with nobody picked (wishlists.visibility
	// can't take a new value without rebuilding the table), and read back by visibleAs.
	VisibleNone = "none"
	// VisibleLink is how lists were once shared with anyone who had the link. It's still
	// taken in, and read from older rows, as VisibleFriends with the link shared.
	VisibleLink = "link"
)

// What one of a list's admins sees of what's been claimed (src/wish/types.ts AdminsSee).
// Each admin has their own (wishlist_admins.sees), so a list for someone can keep it from
// the friend it's for and show it to the friends shopping with its maker.
const (
	// SeeEverything shows the admins who's getting what, and the givers' suggestions
	SeeEverything = "everything"
	// SeeTaken shows the admins only that something's been claimed, not by whom
	SeeTaken = "taken"
	// SeeNothing keeps it all a surprise: no claims and no suggestions
	SeeNothing = "nothing"
)

// Roles a person can have on a list
const (
	RoleAdmin = "admin"
	RoleGiver = "giver"
)

// Limits on what people type
const (
	maxTitle       = 50
	maxForName     = 40
	maxDescription = 600
	maxName        = 120
	maxURL         = 1000
	maxPrice       = 20
	maxNote        = 300
	// maxQuantity is the most of one thing a list can ask for
	maxQuantity = 99
	// A thing's answers to its questions (Details): how many, and how long their names
	// (size, ring_size) and answers can be
	maxDetails      = 16
	maxDetailKey    = 24
	maxDetailAnswer = 60
	maxItems        = 200
)

var (
	// ErrNotFound is a list (or item) that isn't there, or that this person can't see:
	// the two look the same, so a private list's link doesn't give it away
	ErrNotFound = errors.New("not found")
	// ErrForbidden is something this person can see but can't do
	ErrForbidden = errors.New("forbidden")
)

// today is the server's day, like the rest of the app's; tests set it
var today = func() string { return time.Now().Format(time.DateOnly) }

// ended is whether a list whose occasion is date is over: from the day after
func ended(date string) bool { return date != "" && date < today() }

// errEnded is a change a list that's over no longer takes
var errEnded = InvalidError{"This list has ended"}

// InvalidError is a request that asks for something that doesn't make sense, with what to
// say about it
type InvalidError struct{ Message string }

func (e InvalidError) Error() string { return e.Message }

func invalid(format string, args ...any) error {
	return InvalidError{fmt.Sprintf(format, args...)}
}

// Settings are the answers to the walkthrough's questions (src/wish/types.ts ListSettings)
type Settings struct {
	Kind  string `json:"kind"`
	Title string `json:"title"`
	// More about it, for the givers
	Description string `json:"description"`
	ForName     string `json:"forName"`
	// The occasion's day, YYYY-MM-DD: the list ends after it. "" keeps it going.
	Date       string `json:"date"`
	Visibility string `json:"visibility"`
	// Anyone with the link can open it, friends or not, and it's kept on their home page
	// once they have
	LinkShared bool `json:"linkShared"`
	// What it's for (src/wish/words.ts OCCASIONS): it picks the list's colors. "" for
	// lists made before occasions were kept
	Occasion string `json:"occasion"`
	// The friend a list for someone is for, if they're on here: they run it too. "" for
	// someone who isn't.
	ForUserID string `json:"forUserId"`
	// The list is kept from ForUserID altogether: they don't run it, and can't open it even
	// with its link or as a friend of its admins. Only for a list for someone on here.
	HiddenFromThem bool `json:"hiddenFromThem"`
	// No longer used: givers only ever post what they already bought off the list. Kept
	// so older pages and the column still round-trip.
	NoSuggestions bool `json:"noSuggestions"`
}

// visibleAs is a row's visibility as the API gives it: picked friends with nobody picked
// is no one
const visibleAs = `CASE WHEN w.visibility = 'chosen' AND NOT EXISTS (
	SELECT 1 FROM wishlist_viewers v WHERE v.wishlist_id = w.id) THEN 'none' ELSE w.visibility END`

// stored is the visibility kept in the row: no one is picked friends with nobody picked
func (s Settings) stored() string {
	if s.Visibility == VisibleNone {
		return VisibleChosen
	}
	return s.Visibility
}

// read takes in a row's visibility: an older 'link' list is its admins' friends', with
// its link shared
func (s *Settings) read() {
	if s.Visibility == VisibleLink {
		s.Visibility, s.LinkShared = VisibleFriends, true
	}
}

// occasions are the occasions a list can be for; anything else is kept as ""
var occasions = []string{"birthday", "christmas", "wedding", "baby", "graduation", "anything", "custom"}

// clean trims the settings and checks them
func (s *Settings) clean() error {
	s.Title = strings.TrimSpace(s.Title)
	s.ForName = strings.TrimSpace(s.ForName)
	s.Description = strings.TrimSpace(s.Description)
	s.Date = strings.TrimSpace(s.Date)
	if !slices.Contains(occasions, s.Occasion) {
		s.Occasion = ""
	}
	switch s.Kind {
	case KindMe, KindSomeone, KindUs:
	default:
		return invalid("Pick who the list is for")
	}
	// A list for someone says who; a list for "us" may name the other half (a friend,
	// who runs it, or just a name); a list for me has no one else
	if s.Kind == KindMe {
		s.ForName = ""
		s.ForUserID = ""
	} else if s.Kind == KindSomeone && s.ForName == "" && s.ForUserID == "" {
		return invalid("Say who the list is for")
	}
	// A friend on here is linked, never named: the list shows their name as it is now
	if s.ForUserID != "" {
		s.ForName = ""
	}
	if s.Kind != KindSomeone || s.ForUserID == "" {
		s.HiddenFromThem = false
	}
	if utf8.RuneCountInString(s.Title) > maxTitle {
		return invalid("Keep the name under %d characters", maxTitle)
	}
	if utf8.RuneCountInString(s.Description) > maxDescription {
		return invalid("Keep the description under %d characters", maxDescription)
	}
	if utf8.RuneCountInString(s.ForName) > maxForName {
		return invalid("Keep their name under %d characters", maxForName)
	}
	if s.Date != "" {
		if _, err := time.Parse(time.DateOnly, s.Date); err != nil {
			return invalid("That date doesn't look right")
		}
	}
	switch s.Visibility {
	case VisibleLink:
		s.Visibility, s.LinkShared = VisibleFriends, true
	case VisibleFriends, VisibleChosen, VisibleNone:
	default:
		return invalid("Pick who can see the list")
	}
	return nil
}

// seeRank orders the answers from least seen to most
var seeRank = map[string]int{SeeNothing: 0, SeeTaken: 1, SeeEverything: 2}

// AdminSees is what each of a list's admins sees of what's been bought, by user id
// (src/wish/types.ts AdminSees)
type AdminSees map[string]string

// check is whether every answer in sees is one of the three
func (sees AdminSees) check() error {
	for _, see := range sees {
		switch see {
		case SeeEverything, SeeTaken, SeeNothing:
		default:
			return invalid("Pick what everyone will see of what's been bought")
		}
	}
	return nil
}

// adminSees is what each of admins will see: what in says, or else what they saw before
// (was), or else nothing, so whoever's left out is kept from it. The maker of a list for
// someone always sees everything; once it isn't one, what they saw as its maker doesn't
// carry over.
func adminSees(kind, wasKind, maker string, admins []string, in, was AdminSees) AdminSees {
	sees := AdminSees{}
	for _, admin := range admins {
		see, ok := in[admin]
		if !ok && !(admin == maker && wasKind == KindSomeone && kind != KindSomeone) {
			see, ok = was[admin]
		}
		if !ok {
			see = SeeNothing
		}
		if admin == maker && kind == KindSomeone {
			see = SeeEverything
		}
		sees[admin] = see
	}
	return sees
}

// legacyAdminsSee is the least any admin sees, but a list for someone's maker, for
// wishlists.admins_see: one answer for every admin, the way lists were before each had
// their own. Only the code running before that kept it reads it.
func legacyAdminsSee(kind, maker string, sees AdminSees) string {
	least, counted := SeeEverything, false
	for admin, see := range sees {
		if admin == maker && kind == KindSomeone {
			continue
		}
		counted = true
		if see == SeeNothing || (see == SeeTaken && least == SeeEverything) {
			least = see
		}
	}
	if !counted {
		return SeeNothing
	}
	return least
}

// insertAdmins puts admins on list listID, each seeing what sees says
func insertAdmins(ctx context.Context, q querier, listID string, admins []string, sees AdminSees) error {
	for _, admin := range admins {
		if _, err := q.ExecContext(ctx, `INSERT INTO wishlist_admins (wishlist_id, user_id, sees) VALUES (?, ?, ?)`, listID, admin, sees[admin]); err != nil {
			return err
		}
	}
	return nil
}

// ItemInput is a thing to put on a list, or a change to one
type ItemInput struct {
	Name string `json:"name"`
	URL  string `json:"url"`
	// A picture of it, from the link's preview
	Image string `json:"image"`
	// Its runner would rather show the drawing of its kind than its picture, which is
	// kept to swap back to
	Drawn   bool   `json:"drawn"`
	Price   string `json:"price"`
	Note    string `json:"note"`
	Starred bool   `json:"starred"`
	// How many of it: 0 (left out) is 1
	Quantity int `json:"quantity"`
	// Its answers to the optional questions for its kind of thing (src/wish/questions.ts):
	// question to answer. A blank answer is a question its runner skipped: dealt with, so
	// it isn't asked again, but there's nothing to show. A question that isn't here is
	// still to ask.
	Details map[string]string `json:"details"`
	// From a giver adding it: something they already got that wasn't on the list,
	// posted so the others know. Ignored from admins, and on changes.
	Extra bool `json:"extra"`
	// From the add sheet: its picture (or none) was picked from pictures already looked
	// for, so the backfill doesn't search for one again. Ignored on changes.
	PictureChosen bool `json:"pictureChosen"`
	// On a list for "us", which of its people it's for (Item.ForWhom); "" for no one in
	// particular
	ForWhom string `json:"forWhom"`
}

func (in *ItemInput) clean() error {
	in.Name = strings.TrimSpace(in.Name)
	in.URL = strings.TrimSpace(in.URL)
	in.Image = strings.TrimSpace(in.Image)
	in.Price = strings.TrimSpace(in.Price)
	in.Note = strings.TrimSpace(in.Note)
	if in.Name == "" {
		return invalid("Say what it is")
	}
	if utf8.RuneCountInString(in.Name) > maxName {
		return invalid("Keep the name under %d characters", maxName)
	}
	if in.URL != "" {
		// People paste "amazon.com/…" without the scheme
		if !strings.Contains(in.URL, "://") {
			in.URL = "https://" + in.URL
		}
		u, err := url.Parse(in.URL)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || len(in.URL) > maxURL {
			return invalid("That link doesn't look right")
		}
	}
	if in.Image != "" {
		u, err := url.Parse(in.Image)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || len(in.Image) > maxURL {
			return invalid("That picture's link doesn't look right")
		}
	}
	if utf8.RuneCountInString(in.Price) > maxPrice {
		return invalid("Keep the price short")
	}
	if utf8.RuneCountInString(in.Note) > maxNote {
		return invalid("Keep the note under %d characters", maxNote)
	}
	if in.Quantity == 0 {
		in.Quantity = 1
	}
	if in.Quantity < 1 || in.Quantity > maxQuantity {
		return invalid("Ask for between 1 and %d", maxQuantity)
	}
	details := make(map[string]string, len(in.Details))
	for key, answer := range in.Details {
		answer = strings.TrimSpace(answer)
		if !detailKey.MatchString(key) {
			return invalid("That detail doesn't look right")
		}
		if utf8.RuneCountInString(answer) > maxDetailAnswer {
			return invalid("Keep each detail under %d characters", maxDetailAnswer)
		}
		details[key] = answer
	}
	if len(details) > maxDetails {
		return invalid("That's too many details")
	}
	in.Details = details
	return nil
}

// detailKey is what a question's name may be: ring_size, color
var detailKey = regexp.MustCompile(`^[a-z][a-z0-9_]{0,` + strconv.Itoa(maxDetailKey-1) + `}$`)

// detailsJSON is details as stored: a JSON object, "{}" for none
func detailsJSON(details map[string]string) string {
	if len(details) == 0 {
		return "{}"
	}
	b, _ := json.Marshal(details)
	return string(b)
}

// ownSizes are the kinds of thing that ask their own size (src/wish/questions.ts)
var ownSizes = map[Category]string{
	CategoryShoes:   "shoe_size",
	CategoryJewelry: "ring_size",
	CategoryBaby:    "baby_size",
}

// sizeFor moves a plain "size" (read off a pasted line: "slippers - size 8") onto the size
// its kind asks, so it answers that question rather than sitting beside it
func sizeFor(category Category, details map[string]string) {
	own, ok := ownSizes[category]
	if !ok || details["size"] == "" || details[own] != "" {
		return
	}
	details[own] = details["size"]
	delete(details, "size")
}

// parseDetails reads details as stored; anything unreadable is none
func parseDetails(stored string) map[string]string {
	details := map[string]string{}
	_ = json.Unmarshal([]byte(stored), &details)
	return details
}

// NewList is everything the walkthrough asks, sent at the end
type NewList struct {
	Settings
	// Who runs it with the maker: their friends
	Admins []string `json:"admins"`
	// What each admin, the maker too, sees of what's been bought; anyone left out sees nothing
	AdminSees AdminSees `json:"adminSees"`
	// Who can see it, when Visibility is VisibleChosen: their friends
	Viewers []string    `json:"viewers"`
	Items   []ItemInput `json:"items"`
	// What its maker will hear about it, picked as it's made; nil is everything they may
	Notify *Notify `json:"notify"`
}

// Summary is a list as it shows on the home page (src/wish/types.ts ListSummary)
type Summary struct {
	ID string `json:"id"`
	Settings
	Admins []models.User `json:"admins"`
	// The friend it's for (ForUserID), to wear their face; nil when it isn't for one
	ForUser   *models.User `json:"forUser"`
	ItemCount int          `json:"itemCount"`
	Role      string       `json:"role"`
	// Its day has passed
	Ended bool `json:"ended"`
}

// Claim is someone getting a thing on a list, as far as the person asking may know of it
// (src/wish/types.ts Claim)
type Claim struct {
	// Who's getting it: nil when the list's admins only see that it's taken
	By *models.User `json:"by"`
	// The person asking is the one getting it
	Mine bool `json:"mine"`
}

// Item is a thing on a list (src/wish/types.ts Item)
type Item struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	URL   string `json:"url"`
	Image string `json:"image"`
	// Shown as the drawing of its kind instead of its picture (ItemInput.Drawn)
	Drawn   bool   `json:"drawn"`
	Price   string `json:"price"`
	Note    string `json:"note"`
	Starred bool   `json:"starred"`
	// How many of it the list wants
	Quantity int `json:"quantity"`
	// A giver's "I got some": the thing on the list it's some of. Always an Extra; nil
	// for the rest, and for one whose thing was taken off.
	OfItem *int64 `json:"ofItem"`
	// Its answers to its questions, as ItemInput.Details: never nil. Only those who can
	// change it get the skipped (blank) ones.
	Details map[string]string `json:"details"`
	// What kind of thing it is, guessed from its name and link (CategoryOf), for a
	// drawing when it has no picture
	Category Category `json:"category"`
	// A giver's idea rather than the admins' own: who suggested it
	SuggestedBy *models.User `json:"suggestedBy"`
	// A friend's idea its admins took on as the list's own (AcceptSuggestion): who
	// suggested it, for the credit. nil for the rest, suggestions included.
	IdeaFrom *models.User `json:"ideaFrom"`
	// A gift SuggestedBy already got that wasn't on the list
	Extra bool `json:"extra"`
	// On a list for "us", which of its people it's for: one of its admins' ids, or
	// ForNamed for the other half named but not on here. "" for no one in particular.
	ForWhom string `json:"forWhom"`
	// The person asking may change or remove it
	CanEdit bool `json:"canEdit"`
	// Someone's getting it; nil when it's open, or when the asker isn't to know
	Claim *Claim `json:"claim"`
	// Givers' questions about it and the answers, in the order asked
	Questions []AskedQuestion `json:"questions"`
}

// List is a whole list as one person sees it (src/wish/types.ts List)
type List struct {
	ID string `json:"id"`
	Settings
	CreatedBy string        `json:"createdBy"`
	Admins    []models.User `json:"admins"`
	// What each of Admins sees of what's been bought, by id, before the list ends
	AdminSees AdminSees `json:"adminSees"`
	// The friend it's for (ForUserID), to wear their face; nil when it isn't for one
	ForUser *models.User `json:"forUser"`
	// Who was picked to see it: only for its admins, when Visibility is VisibleChosen
	Viewers []models.User `json:"viewers"`
	Role    string        `json:"role"`
	// The person asking may claim things on it
	CanClaim bool `json:"canClaim"`
	// How much of the claims the person asking sees: everything for givers, and for whoever
	// made a list for someone; what AdminSees says for the rest of its admins, until the list
	// ends and they see everything
	YouSee string `json:"youSee"`
	// Its day has passed: nothing new can be claimed or added by givers
	Ended bool   `json:"ended"`
	Items []Item `json:"items"`
	// Its own cover picture, behind the top of the list; nil when it has none
	Cover *Cover `json:"cover"`
	// The drawn background its runners picked (src/wish/covers/art); "" leaves it to the
	// list's words
	Art string `json:"art"`
	// What the person asking hears about it
	Notify ListNotify `json:"notify"`
}

// idAlphabet leaves out look-alikes (0/o, 1/l/i), since people read links aloud
const idAlphabet = "abcdefghjkmnpqrstuvwxyz23456789"

func newID() (string, error) { return newKey(8) }

// newKey is n random characters from idAlphabet
func newKey(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	for i := range b {
		b[i] = idAlphabet[int(b[i])%len(idAlphabet)]
	}
	return string(b), nil
}

const userColumns = `u.id, u.username, u.full_name, u.created_at, u.avatar_type, u.avatar_url, u.decoration, u.color_hue`

func userFields(u *models.User) []any {
	return []any{&u.ID, &u.Username, &u.FullName, &u.CreatedAt, &u.AvatarType, &u.AvatarURL, &u.Decoration, &u.ColorHue}
}

// friendsOf selects the ids of userID's accepted friends. It takes userID twice.
const friendsOf = `
	SELECT user2 FROM friendships WHERE user1 = ? AND state = 'accepted'
	UNION SELECT user1 FROM friendships WHERE user2 = ? AND state = 'accepted'`

// Friends are userID's friends, by username: who they can pick to run or see a list
func Friends(ctx context.Context, db *sql.DB, userID string) ([]models.User, error) {
	return queryUsers(ctx, db, `SELECT `+userColumns+` FROM users u WHERE u.id IN (`+friendsOf+`) ORDER BY COALESCE(NULLIF(u.full_name, ''), u.username)`, userID, userID)
}

func queryUsers(ctx context.Context, q querier, query string, args ...any) ([]models.User, error) {
	rows, err := q.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	users := []models.User{}
	for rows.Next() {
		var u models.User
		if err := rows.Scan(userFields(&u)...); err != nil {
			return nil, err
		}
		users = append(users, u)
	}
	return users, rows.Err()
}

type querier interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// onlyFriends checks every one of ids is a friend of userID (or, for keep, already there)
func onlyFriends(ctx context.Context, db querier, userID string, ids []string, keep map[string]bool) ([]string, error) {
	friends, err := queryUsers(ctx, db, `SELECT `+userColumns+` FROM users u WHERE u.id IN (`+friendsOf+`)`, userID, userID)
	if err != nil {
		return nil, err
	}
	ok := map[string]bool{}
	for _, f := range friends {
		ok[f.ID] = true
	}
	seen := map[string]bool{}
	var out []string
	for _, id := range ids {
		if id == userID || seen[id] {
			continue
		}
		if !ok[id] && !keep[id] {
			return nil, invalid("You can only add your friends")
		}
		seen[id] = true
		out = append(out, id)
	}
	return out, nil
}

// Create makes a list from the walkthrough's answers, with userID as its maker
func Create(ctx context.Context, db *sql.DB, userID string, in NewList) (string, error) {
	if err := in.Settings.clean(); err != nil {
		return "", err
	}
	if len(in.Items) > maxItems {
		return "", invalid("That's a lot of things: add the rest once it's made")
	}
	var items []ItemInput
	for _, item := range in.Items {
		// The walkthrough sends its empty rows too
		if strings.TrimSpace(item.Name) == "" {
			continue
		}
		if err := item.clean(); err != nil {
			return "", err
		}
		item.Extra = false
		// The walkthrough doesn't ask whose each thing is; that's for once it's made
		item.ForWhom = ""
		items = append(items, item)
	}
	// The friend it's for runs it with its maker, unless it's hidden from them
	if in.HiddenFromThem {
		if in.ForUserID == userID {
			return "", invalid("You can't hide a list from yourself")
		}
		if _, err := onlyFriends(ctx, db, userID, []string{in.ForUserID}, nil); err != nil {
			return "", err
		}
		in.Admins = without(in.Admins, in.ForUserID)
		in.Viewers = without(in.Viewers, in.ForUserID)
	} else if in.ForUserID != "" {
		in.Admins = append([]string{in.ForUserID}, in.Admins...)
	}
	admins, err := onlyFriends(ctx, db, userID, in.Admins, nil)
	if err != nil {
		return "", err
	}
	if err := in.AdminSees.check(); err != nil {
		return "", err
	}
	admins = append([]string{userID}, admins...)
	sees := adminSees(in.Kind, in.Kind, userID, admins, in.AdminSees, nil)
	var viewers []string
	if in.Visibility == VisibleChosen {
		if viewers, err = onlyFriends(ctx, db, userID, in.Viewers, nil); err != nil {
			return "", err
		}
	}
	id, err := newID()
	if err != nil {
		return "", err
	}

	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	s := in.Settings
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO wishlists (id, kind, title, description, for_name, occasion_date, visibility, link_shared, admins_see, occasion, for_user, hidden_from_them, no_suggestions, created_by)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		id, s.Kind, s.Title, s.Description, s.ForName, nullable(s.Date), s.stored(), s.LinkShared, legacyAdminsSee(s.Kind, userID, sees), s.Occasion, nullable(s.ForUserID), s.HiddenFromThem, s.NoSuggestions, userID); err != nil {
		return "", err
	}
	if err := insertAdmins(ctx, tx, id, admins, sees); err != nil {
		return "", err
	}
	for _, viewer := range viewers {
		if _, err := tx.ExecContext(ctx, `INSERT INTO wishlist_viewers (wishlist_id, user_id) VALUES (?, ?)`, id, viewer); err != nil {
			return "", err
		}
	}
	for _, item := range items {
		if err := insertItem(ctx, tx, id, userID, item); err != nil {
			return "", err
		}
	}
	if in.Notify != nil {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO wishlist_notify (wishlist_id, user_id, bought, added, questions) VALUES (?, ?, ?, ?, ?)`,
			id, userID, in.Notify.Bought, in.Notify.Added, in.Notify.Questions); err != nil {
			return "", err
		}
	}
	if err := muteSurprises(ctx, tx, id); err != nil {
		return "", err
	}
	return id, tx.Commit()
}

// without is ids but id
func without(ids []string, id string) []string {
	return slices.DeleteFunc(slices.Clone(ids), func(other string) bool { return other == id })
}

func nullable(s string) any {
	if s == "" {
		return nil
	}
	return s
}

// insertItem puts item on the list as it is: its ForWhom already checked (checkForWhom)
func insertItem(ctx context.Context, q querier, listID, userID string, item ItemInput) error {
	// An extra comes already claimed and bought by whoever got it
	var claimedBy any
	if item.Extra {
		claimedBy = userID
	}
	res, err := q.ExecContext(ctx, `
		INSERT INTO wishlist_items (wishlist_id, name, url, image_url, drawn, price, note, starred, quantity, details, added_by, extra, for_whom,
			claimed_by, claimed_at, bought_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
			CASE WHEN ? THEN CURRENT_TIMESTAMP END, CASE WHEN ? THEN CURRENT_TIMESTAMP END)`,
		listID, item.Name, item.URL, item.Image, item.Drawn, item.Price, item.Note, item.Starred, item.Quantity, detailsJSON(item.Details), userID, item.Extra, nullable(item.ForWhom),
		claimedBy, item.Extra, item.Extra)
	if err != nil || !item.PictureChosen {
		return err
	}
	// Its picture was settled in the add sheet: the backfill leaves it be, so it isn't
	// searched (and paid for) twice, and a "no picture" picked there stays that way. A
	// thing with no link got its picture from the search, so a rename still finds it a
	// new one (pictureOnEdit); a link's picture may be the shop's own, which stays.
	id, err := res.LastInsertId()
	if err != nil {
		return err
	}
	provider, found := "", personChose
	if item.Image != "" && item.URL == "" {
		provider, found = sharedImageSearcher().provider(), searchedFound
	}
	_, err = q.ExecContext(ctx, `
		INSERT INTO wishlist_image_searches (item_id, provider, found, searched_at)
		VALUES (?, ?, ?, CURRENT_TIMESTAMP)`, id, provider, found)
	return err
}

// access is what one person may do with one list
type access struct {
	settings  Settings
	createdBy string
	admin     bool
	// maker: they made the list
	maker bool
	// What they see of what's been bought, as an admin (wishlist_admins.sees)
	adminSees string
}

// sees is how much of the claims this person sees. Givers see everything. So does whoever
// made a list for someone: they're the one shopping, and they pick what each friend they
// run it with sees. Every other admin sees what their own wishlist_admins.sees says.
func (a access) sees() string {
	if !a.admin || (a.maker && a.settings.Kind == KindSomeone) {
		return SeeEverything
	}
	return a.adminSees
}

// canClaim: givers can always claim; admins only when they see who's getting what anyway
// (a parent buying for their kid), since otherwise they'd be claiming their own gifts
func (a access) canClaim() bool { return a.sees() == SeeEverything }

// seesSuggestions: givers always do; admins only when nothing's a surprise
func (a access) seesSuggestions() bool { return a.sees() == SeeEverything }

// shown is how much of the claims and suggestions this person is shown: what sees says
// until the list's day has passed, and then everything, so its people find out who got
// them what. Only showing: what they may do (claim, change suggestions) still goes by sees.
func (a access) shown() string {
	if ended(a.settings.Date) {
		return SeeEverything
	}
	return a.sees()
}

// canSee is whether userID may see list listID. It takes the user's id five times over:
// see canSeeArgs. A list hidden from the friend it's for is hidden from them first.
const canSee = `(
	NOT (w.hidden_from_them = 1 AND COALESCE(w.for_user, '') = ?) AND (
	EXISTS (SELECT 1 FROM wishlist_admins a WHERE a.wishlist_id = w.id AND a.user_id = ?)
	OR w.link_shared = 1 OR w.visibility = 'link'
	OR (w.visibility IN ('link', 'friends') AND EXISTS (
		SELECT 1 FROM wishlist_admins a WHERE a.wishlist_id = w.id AND a.user_id IN (` + friendsOf + `)))
	OR (w.visibility = 'chosen' AND EXISTS (
		SELECT 1 FROM wishlist_viewers v WHERE v.wishlist_id = w.id AND v.user_id = ?)))
)`

func canSeeArgs(userID string) []any { return []any{userID, userID, userID, userID, userID} }

// load is the list's settings and what userID may do with it, or ErrNotFound if they
// can't see it
func load(ctx context.Context, q querier, listID, userID string) (access, error) {
	var a access
	var occasionDate, forUser, adminSees sql.NullString
	err := q.QueryRowContext(ctx, `
		SELECT w.kind, w.title, w.description, w.for_name, w.occasion_date, `+visibleAs+`, w.link_shared, w.occasion, w.for_user, w.hidden_from_them, w.no_suggestions, w.created_by,
			(SELECT a.sees FROM wishlist_admins a WHERE a.wishlist_id = w.id AND a.user_id = ?)
		FROM wishlists w WHERE w.id = ? AND `+canSee,
		append([]any{userID, listID}, canSeeArgs(userID)...)...).Scan(
		&a.settings.Kind, &a.settings.Title, &a.settings.Description, &a.settings.ForName, &occasionDate,
		&a.settings.Visibility, &a.settings.LinkShared, &a.settings.Occasion, &forUser, &a.settings.HiddenFromThem, &a.settings.NoSuggestions, &a.createdBy, &adminSees)
	if err == sql.ErrNoRows {
		return access{}, ErrNotFound
	}
	a.admin = adminSees.Valid
	a.adminSees = adminSees.String
	a.maker = a.createdBy == userID
	a.settings.ForUserID = forUser.String
	a.settings.Date = occasionDate.String
	a.settings.read()
	return a, err
}

// Get is the whole list as userID sees it: an admin sees only as much of the claims and
// suggestions as their own wishlist_admins.sees allows
func Get(ctx context.Context, db *sql.DB, listID, userID string) (List, error) {
	a, err := load(ctx, db, listID, userID)
	if err != nil {
		return List{}, err
	}
	list := List{ID: listID, Settings: a.settings, CreatedBy: a.createdBy, Role: RoleGiver, CanClaim: a.canClaim(), YouSee: a.shown(), Viewers: []models.User{}, Items: []Item{}}
	list.Ended = ended(a.settings.Date)
	if a.admin {
		list.Role = RoleAdmin
	} else if _, err := db.ExecContext(ctx, `
		INSERT INTO wishlist_saved (wishlist_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING`, listID, userID); err != nil {
		// Opening a list (from a shared link, say) puts it on their home page
		return List{}, err
	}
	if list.Admins, err = admins(ctx, db, listID); err != nil {
		return List{}, err
	}
	if list.AdminSees, err = savedSees(ctx, db, listID); err != nil {
		return List{}, err
	}
	if list.ForUser, err = userByID(ctx, db, a.settings.ForUserID); err != nil {
		return List{}, err
	}
	list.ForName = forNameOf(list.ForUser, list.ForName)
	if list.Cover, err = coverOf(ctx, db, listID); err != nil {
		return List{}, err
	}
	if err := db.QueryRowContext(ctx, `SELECT art FROM wishlists WHERE id = ?`, listID).Scan(&list.Art); err != nil {
		return List{}, err
	}
	if list.Notify, err = notifySettings(ctx, db, listID, userID, a); err != nil {
		return List{}, err
	}
	if a.admin && a.settings.Visibility == VisibleChosen {
		if list.Viewers, err = queryUsers(ctx, db, `
			SELECT `+userColumns+` FROM wishlist_viewers v JOIN users u ON u.id = v.user_id
			WHERE v.wishlist_id = ? ORDER BY COALESCE(NULLIF(u.full_name, ''), u.username)`, listID); err != nil {
			return List{}, err
		}
	}
	isAdmin := map[string]bool{}
	for _, admin := range list.Admins {
		isAdmin[admin.ID] = true
	}
	forWhoms := forWhomsOf(a.settings, list.Admins)

	rows, err := db.QueryContext(ctx, `
		SELECT i.id, i.name, i.url, i.image_url, i.drawn, i.price, i.note, i.starred, i.quantity, i.of_item, i.details, i.extra, i.suggested_by, COALESCE(i.for_whom, ''),
			`+userColumns+`,
			c.id, c.username, c.full_name, c.created_at, c.avatar_type, c.avatar_url, c.decoration, c.color_hue
		FROM wishlist_items i
		JOIN users u ON u.id = i.added_by
		LEFT JOIN users c ON c.id = i.claimed_by
		WHERE i.wishlist_id = ?
		ORDER BY i.id`, listID)
	if err != nil {
		return List{}, err
	}
	defer rows.Close()
	// Which items (by index) were whose ideas, for the credit
	ideaFroms := map[int]string{}
	for rows.Next() {
		var item Item
		var details string
		var ideaFrom sql.NullString
		var ofItem sql.NullInt64
		var adder models.User
		var claimer struct {
			ID, Username, FullName, AvatarType, AvatarURL, Decoration sql.NullString
			CreatedAt                                                 sql.NullTime
			ColorHue                                                  sql.NullInt64
		}
		if err := rows.Scan(append(append([]any{&item.ID, &item.Name, &item.URL, &item.Image, &item.Drawn, &item.Price, &item.Note, &item.Starred, &item.Quantity, &ofItem, &details, &item.Extra, &ideaFrom, &item.ForWhom},
			userFields(&adder)...),
			&claimer.ID, &claimer.Username, &claimer.FullName, &claimer.CreatedAt, &claimer.AvatarType, &claimer.AvatarURL, &claimer.Decoration, &claimer.ColorHue)...); err != nil {
			return List{}, err
		}
		if ofItem.Valid {
			item.OfItem = &ofItem.Int64
		}
		item.Details = parseDetails(details)
		item.Category = CategoryOf(item.Name, item.URL)
		sizeFor(item.Category, item.Details)
		// Someone who's left the list, or a list no longer for "us": for no one in particular
		if !forWhoms[item.ForWhom] {
			item.ForWhom = ""
		}
		// A gift a friend posted as bought is kept as one, even once they run the list: it
		// says something was got
		suggestion := !isAdmin[adder.ID] || item.Extra
		if !suggestion && ideaFrom.Valid {
			// Looked up once the rows are read, as a query can't run while they're open
			ideaFroms[len(list.Items)] = ideaFrom.String
		}
		if suggestion {
			if a.shown() != SeeEverything {
				continue
			}
			item.SuggestedBy = &adder
		}
		item.CanEdit = adder.ID == userID || (a.admin && !suggestion) || (a.admin && a.seesSuggestions())
		if !item.CanEdit {
			// What was skipped is the runners' business: givers see answers only
			for key, answer := range item.Details {
				if answer == "" {
					delete(item.Details, key)
				}
			}
		}
		if claimer.ID.Valid {
			by := models.User{ID: claimer.ID.String, Username: claimer.Username.String, FullName: claimer.FullName.String, CreatedAt: claimer.CreatedAt.Time,
				AvatarType: claimer.AvatarType.String, AvatarURL: claimer.AvatarURL.String, Decoration: claimer.Decoration.String}
			if claimer.ColorHue.Valid {
				hue := int(claimer.ColorHue.Int64)
				by.ColorHue = &hue
			}
			switch {
			// Your own claim is never a surprise to you, whatever the list hides
			case a.shown() == SeeEverything || by.ID == userID:
				item.Claim = &Claim{By: &by, Mine: by.ID == userID}
			case a.shown() == SeeTaken:
				item.Claim = &Claim{}
			}
		}
		list.Items = append(list.Items, item)
	}
	if err := rows.Err(); err != nil {
		return List{}, err
	}
	rows.Close()
	for i, id := range ideaFroms {
		if list.Items[i].IdeaFrom, err = userByID(ctx, db, id); err != nil {
			return List{}, err
		}
	}
	if err := questionsFor(ctx, db, listID, userID, a.admin && a.shown() != SeeEverything, list.Items); err != nil {
		return List{}, err
	}
	return list, nil
}

// forNameOf is what a list calls who it's for. A friend on here is never named in the
// list, only linked, so they go by their name as it is now; anyone else, by the name the
// list was given.
func forNameOf(forUser *models.User, kept string) string {
	if forUser == nil {
		return kept
	}
	return firstNameOf(*forUser)
}

// titleOf is a list's title as viewerID sees it. One left blank is named for whose it is,
// from everyone's names as they are now, so no one's name is ever kept in it: "my
// wishlist" to its maker, "Pa's wishlist" to everyone else (src/wish/ui.tsx listTitle).
func titleOf(title, kind, forName, forUserID string, admins []models.User, viewerID string) string {
	if title != "" {
		return title
	}
	runs := slices.ContainsFunc(admins, func(u models.User) bool { return u.ID == viewerID })
	var whose string
	switch {
	case kind == KindSomeone:
		whose = possessive(forName)
	case runs && kind == KindUs:
		return "Our wishlist"
	case runs:
		return "My wishlist"
	default:
		people := make([]string, 0, len(admins)+1)
		for _, u := range admins {
			people = append(people, firstNameOf(u))
		}
		// The other half of a list for "us", named but not on here
		if kind == KindUs && forUserID == "" && forName != "" {
			people = append(people, forName)
		}
		whose = possessive(andList(people))
	}
	if whose == "" {
		return "Their wishlist"
	}
	return whose + " wishlist"
}

// possessive is "Pa's", "James'", or "" for no one
func possessive(name string) string {
	switch {
	case name == "":
		return ""
	case strings.HasSuffix(name, "s"):
		return name + "'"
	default:
		return name + "'s"
	}
}

// andList is "Ann", "Ann & Dee", "Ann, Bo & Dee"
func andList(names []string) string {
	if len(names) <= 1 {
		return strings.Join(names, "")
	}
	return strings.Join(names[:len(names)-1], ", ") + " & " + names[len(names)-1]
}

// userByID is the user with id, or nil for "" or someone who's gone
func userByID(ctx context.Context, q querier, id string) (*models.User, error) {
	if id == "" {
		return nil, nil
	}
	users, err := queryUsers(ctx, q, `SELECT `+userColumns+` FROM users u WHERE u.id = ?`, id)
	if err != nil || len(users) == 0 {
		return nil, err
	}
	return &users[0], nil
}

// savedSees is what each of list listID's admins sees, as kept
func savedSees(ctx context.Context, q querier, listID string) (AdminSees, error) {
	rows, err := q.QueryContext(ctx, `SELECT user_id, sees FROM wishlist_admins WHERE wishlist_id = ?`, listID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	sees := AdminSees{}
	for rows.Next() {
		var admin, see string
		if err := rows.Scan(&admin, &see); err != nil {
			return nil, err
		}
		sees[admin] = see
	}
	return sees, rows.Err()
}

func admins(ctx context.Context, q querier, listID string) ([]models.User, error) {
	// The maker first, then the rest by name
	return queryUsers(ctx, q, `
		SELECT `+userColumns+` FROM wishlist_admins a
		JOIN users u ON u.id = a.user_id
		JOIN wishlists w ON w.id = a.wishlist_id
		WHERE a.wishlist_id = ?
		ORDER BY u.id != w.created_by, COALESCE(NULLIF(u.full_name, ''), u.username)`, listID)
}

// Mine are the lists userID runs; Shared are the ones their friends have shared with them,
// or that they're getting something from. Soonest occasion first, then newest.
func Mine(ctx context.Context, db *sql.DB, userID string) ([]Summary, error) {
	return summaries(ctx, db, RoleAdmin, `w.id IN (SELECT wishlist_id FROM wishlist_admins WHERE user_id = ?)`, userID)
}

func Shared(ctx context.Context, db *sql.DB, userID string) ([]Summary, error) {
	// Lists they can see that are their friends', picked for them, or opened from a
	// link; not over, and with something on them from whoever runs them: a list just made
	// and still empty waits until it's filled (its link still opens it)
	// The first IN only narrows: it finds the few lists that could pass from userID's side
	// (their friends' lists, their chosen ones, their saved ones) through indexes, so
	// the rest isn't checked against every list there is
	return summaries(ctx, db, RoleGiver, `
		w.id IN (
			SELECT a.wishlist_id FROM wishlist_admins a WHERE a.user_id IN (`+friendsOf+`)
			UNION SELECT wishlist_id FROM wishlist_viewers WHERE user_id = ?
			UNION SELECT wishlist_id FROM wishlist_saved WHERE user_id = ?)
		AND w.id NOT IN (SELECT wishlist_id FROM wishlist_admins WHERE user_id = ?)
		AND NOT (w.hidden_from_them = 1 AND COALESCE(w.for_user, '') = ?)
		AND (w.occasion_date IS NULL OR w.occasion_date >= ?)
		AND EXISTS (SELECT 1 FROM wishlist_items i WHERE i.wishlist_id = w.id AND i.extra = 0 AND i.added_by IN (
			SELECT a.user_id FROM wishlist_admins a WHERE a.wishlist_id = w.id))
		AND (
			(w.visibility IN ('link', 'friends') AND EXISTS (
				SELECT 1 FROM wishlist_admins a WHERE a.wishlist_id = w.id AND a.user_id IN (`+friendsOf+`)))
			OR (w.visibility = 'chosen' AND EXISTS (
				SELECT 1 FROM wishlist_viewers v WHERE v.wishlist_id = w.id AND v.user_id = ?))
			OR ((w.link_shared = 1 OR w.visibility = 'link') AND EXISTS (
				SELECT 1 FROM wishlist_saved s WHERE s.wishlist_id = w.id AND s.user_id = ?))
		)`, userID, userID, userID, userID, userID, userID, today(), userID, userID, userID, userID)
}

func summaries(ctx context.Context, db *sql.DB, role, where string, args ...any) ([]Summary, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT w.id, w.kind, w.title, w.description, w.for_name, w.occasion_date, `+visibleAs+`, w.link_shared, w.occasion, COALESCE(w.for_user, ''), w.hidden_from_them,
			(SELECT COUNT(*) FROM wishlist_items i WHERE i.wishlist_id = w.id AND i.extra = 0 AND i.added_by IN (
				SELECT user_id FROM wishlist_admins a WHERE a.wishlist_id = w.id))
		FROM wishlists w WHERE `+where+`
		ORDER BY w.occasion_date IS NULL, w.occasion_date, w.created_at DESC`, args...)
	if err != nil {
		return nil, err
	}
	list := []Summary{}
	for rows.Next() {
		s := Summary{Role: role}
		var occasionDate sql.NullString
		if err := rows.Scan(&s.ID, &s.Kind, &s.Title, &s.Description, &s.ForName, &occasionDate, &s.Visibility, &s.LinkShared, &s.Occasion, &s.ForUserID, &s.HiddenFromThem, &s.ItemCount); err != nil {
			rows.Close()
			return nil, err
		}
		s.Date = occasionDate.String
		s.Settings.read()
		s.Ended = ended(s.Date)
		list = append(list, s)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range list {
		if list[i].Admins, err = admins(ctx, db, list[i].ID); err != nil {
			return nil, err
		}
		if list[i].ForUser, err = userByID(ctx, db, list[i].ForUserID); err != nil {
			return nil, err
		}
		list[i].ForName = forNameOf(list[i].ForUser, list[i].ForName)
	}
	return list, nil
}

// Update is a list's new settings, admins and viewers
type Update struct {
	Settings
	Admins []string `json:"admins"`
	// What each admin sees of what's been bought; anyone left out keeps what they saw, or,
	// new to it, sees nothing
	AdminSees AdminSees `json:"adminSees"`
	Viewers   []string  `json:"viewers"`
}

// Change saves new answers to the walkthrough's questions. Only admins may; whoever made
// the list stays one of them.
func Change(ctx context.Context, db *sql.DB, listID, userID string, in Update) error {
	a, err := load(ctx, db, listID, userID)
	if err != nil {
		return err
	}
	if !a.admin {
		return ErrForbidden
	}
	if err := in.Settings.clean(); err != nil {
		return err
	}
	if err := in.AdminSees.check(); err != nil {
		return err
	}
	// Who it's for, and whether it's hidden from them, are its maker's to change. Anyone
	// else running it could otherwise unhide it, or take a list for someone apart (and with
	// it what its maker picked for each of them to see) by making it another kind.
	if !a.maker && (in.Kind != a.settings.Kind || in.ForUserID != a.settings.ForUserID ||
		in.ForName != a.settings.ForName || in.HiddenFromThem != a.settings.HiddenFromThem) {
		return invalid("Only whoever made the list can change who it's for")
	}
	// A day that's passed ends the list, and an ended list shows everyone who got what: a
	// list isn't ended early by moving its day back, so nobody's surprise is spoiled by it
	if in.Date != a.settings.Date && ended(in.Date) {
		return invalid("Pick a day that hasn't passed yet")
	}
	// On a list for someone, what the other admins see is the maker's to pick: the others
	// are the ones it's kept from
	if !a.maker && (a.settings.Kind == KindSomeone || in.Kind == KindSomeone) {
		in.AdminSees = nil
	}
	wasSees, err := savedSees(ctx, db, listID)
	if err != nil {
		return err
	}
	// Anywhere else each runner's surprise is their own: anyone may keep more from someone
	// else running it, but only they let themselves see more
	if !(a.maker && in.Kind == KindSomeone) {
		for admin, see := range in.AdminSees {
			if was, ok := wasSees[admin]; ok && admin != userID && seeRank[see] > seeRank[was] {
				in.AdminSees[admin] = was
			}
		}
	}
	keep := func(table string) (map[string]bool, error) {
		users, err := queryUsers(ctx, db, `SELECT `+userColumns+` FROM `+table+` t JOIN users u ON u.id = t.user_id WHERE t.wishlist_id = ?`, listID)
		set := map[string]bool{}
		for _, u := range users {
			set[u.ID] = true
		}
		return set, err
	}
	currentAdmins, err := keep("wishlist_admins")
	if err != nil {
		return err
	}
	currentViewers, err := keep("wishlist_viewers")
	if err != nil {
		return err
	}
	// The friend it's for runs it too, unless it's hidden from them: a friend of whoever's
	// changing it, or the one it was for already
	if in.ForUserID != "" && in.ForUserID == a.settings.ForUserID {
		currentAdmins[in.ForUserID] = true
	}
	if in.HiddenFromThem {
		if in.ForUserID == userID || in.ForUserID == a.createdBy {
			return invalid("You can't hide a list from yourself")
		}
		if _, err := onlyFriends(ctx, db, userID, []string{in.ForUserID}, currentAdmins); err != nil {
			return err
		}
		in.Admins = without(in.Admins, in.ForUserID)
		in.Viewers = without(in.Viewers, in.ForUserID)
	} else if in.ForUserID != "" {
		in.Admins = append([]string{in.ForUserID}, in.Admins...)
	}
	// Friends of whoever's changing it, or people already on it
	newAdmins, err := onlyFriends(ctx, db, userID, append([]string{userID}, in.Admins...), currentAdmins)
	if err != nil {
		return err
	}
	newAdmins = append([]string{userID}, newAdmins...)
	if !slices.Contains(newAdmins, a.createdBy) {
		newAdmins = append(newAdmins, a.createdBy)
	}
	sees := adminSees(in.Kind, a.settings.Kind, a.createdBy, newAdmins, in.AdminSees, wasSees)
	var newViewers []string
	if in.Visibility == VisibleChosen {
		if newViewers, err = onlyFriends(ctx, db, userID, in.Viewers, currentViewers); err != nil {
			return err
		}
	}

	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	s := in.Settings
	if _, err := tx.ExecContext(ctx, `
		UPDATE wishlists SET kind = ?, title = ?, description = ?, for_name = ?, occasion_date = ?, visibility = ?, link_shared = ?, admins_see = ?, occasion = ?, for_user = ?, hidden_from_them = ?, no_suggestions = ?
		WHERE id = ?`, s.Kind, s.Title, s.Description, s.ForName, nullable(s.Date), s.stored(), s.LinkShared, legacyAdminsSee(s.Kind, a.createdBy, sees), s.Occasion, nullable(s.ForUserID), s.HiddenFromThem, s.NoSuggestions, listID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM wishlist_admins WHERE wishlist_id = ?`, listID); err != nil {
		return err
	}
	if err := insertAdmins(ctx, tx, listID, newAdmins, sees); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM wishlist_viewers WHERE wishlist_id = ?`, listID); err != nil {
		return err
	}
	for _, viewer := range newViewers {
		if _, err := tx.ExecContext(ctx, `INSERT INTO wishlist_viewers (wishlist_id, user_id) VALUES (?, ?)`, listID, viewer); err != nil {
			return err
		}
	}
	if err := muteSurprises(ctx, tx, listID); err != nil {
		return err
	}
	return tx.Commit()
}

// Delete removes a list and everything on it. Only its admins may.
func Delete(ctx context.Context, db *sql.DB, listID, userID string) error {
	a, err := load(ctx, db, listID, userID)
	if err != nil {
		return err
	}
	if !a.admin {
		return ErrForbidden
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// Children first: production's connection may not cascade
	for _, table := range []string{"wishlist_items", "wishlist_viewers", "wishlist_admins", "wishlist_saved", "wishlist_covers"} {
		if _, err := tx.ExecContext(ctx, `DELETE FROM `+table+` WHERE wishlist_id = ?`, listID); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM wishlists WHERE id = ?`, listID); err != nil {
		return err
	}
	return tx.Commit()
}

// AddItem puts a thing on a list: from an admin, one of the list's own; from anyone else
// who can see it, a gift they already got off the list
func AddItem(ctx context.Context, db *sql.DB, listID, userID string, in ItemInput) error {
	a, err := load(ctx, db, listID, userID)
	if err != nil {
		return err
	}
	// A giver only posts what they already bought that isn't on the list, so nobody
	// doubles up: never an idea for it
	in.Extra = !a.admin
	if !a.admin && ended(a.settings.Date) {
		return errEnded
	}
	if err := in.clean(); err != nil {
		return err
	}
	if err := checkForWhom(ctx, db, listID, a.settings, in.ForWhom); err != nil {
		return err
	}
	var count int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM wishlist_items WHERE wishlist_id = ?`, listID).Scan(&count); err != nil {
		return err
	}
	if count >= maxItems {
		return invalid("This list is full")
	}
	return insertItem(ctx, db, listID, userID, in)
}

// ForNamed is Item.ForWhom for the other half of a list for "us" who's named but isn't
// on here (Settings.ForName)
const ForNamed = "named"

// forWhomsOf is who a list's things can be for, as Item.ForWhom: the people a list for
// "us" is for, when there's more than one of them. None for any other list.
func forWhomsOf(s Settings, admins []models.User) map[string]bool {
	whoms := map[string]bool{}
	if s.Kind != KindUs {
		return whoms
	}
	for _, admin := range admins {
		whoms[admin.ID] = true
	}
	if s.ForUserID == "" && s.ForName != "" {
		whoms[ForNamed] = true
	}
	if len(whoms) < 2 {
		return map[string]bool{}
	}
	return whoms
}

// checkForWhom is an error unless forWhom ("" for no one in particular) is one of the
// people the list's things can be for
func checkForWhom(ctx context.Context, q querier, listID string, s Settings, forWhom string) error {
	if forWhom == "" {
		return nil
	}
	people, err := admins(ctx, q, listID)
	if err != nil {
		return err
	}
	if !forWhomsOf(s, people)[forWhom] {
		return invalid("Pick who it's for from the people the list is for")
	}
	return nil
}

// item is one thing on a list, and what userID may do with it
type item struct {
	access
	addedBy    string
	suggestion bool
	extra      bool
	claimedBy  string
	// The thing a giver's "I got some" is some of, or 0
	ofItem int64
}

func loadItem(ctx context.Context, db *sql.DB, listID string, itemID int64, userID string) (item, error) {
	a, err := load(ctx, db, listID, userID)
	if err != nil {
		return item{}, err
	}
	it := item{access: a}
	var claimedBy sql.NullString
	err = db.QueryRowContext(ctx, `
		SELECT i.added_by, i.claimed_by, i.extra, COALESCE(i.of_item, 0),
			i.extra OR NOT EXISTS (SELECT 1 FROM wishlist_admins a WHERE a.wishlist_id = i.wishlist_id AND a.user_id = i.added_by)
		FROM wishlist_items i WHERE i.id = ? AND i.wishlist_id = ?`, itemID, listID).Scan(&it.addedBy, &claimedBy, &it.extra, &it.ofItem, &it.suggestion)
	if err == sql.ErrNoRows {
		return item{}, ErrNotFound
	}
	if err != nil {
		return item{}, err
	}
	// A suggestion kept from the admins isn't there, as far as they know
	if it.suggestion && !a.seesSuggestions() {
		return item{}, ErrNotFound
	}
	it.claimedBy = claimedBy.String
	return it, nil
}

func (it item) canEdit(userID string) bool {
	return it.addedBy == userID || (it.admin && !it.suggestion) || (it.admin && it.seesSuggestions())
}

// EditItem changes a thing on a list: its admins can change the list's own things, and
// whoever suggested something can change their suggestion
func EditItem(ctx context.Context, db *sql.DB, listID string, itemID int64, userID string, in ItemInput) error {
	it, err := loadItem(ctx, db, listID, itemID, userID)
	if err != nil {
		return err
	}
	if !it.canEdit(userID) {
		return ErrForbidden
	}
	if err := in.clean(); err != nil {
		return err
	}
	if err := checkForWhom(ctx, db, listID, it.settings, in.ForWhom); err != nil {
		return err
	}
	if err := pictureOnEdit(ctx, db, editSearcher(), itemID, &in); err != nil {
		return err
	}
	_, err = db.ExecContext(ctx, `
		UPDATE wishlist_items SET name = ?, url = ?, image_url = ?, drawn = ?, price = ?, note = ?, starred = ?, quantity = ?, details = ?, for_whom = ? WHERE id = ?`,
		in.Name, in.URL, in.Image, in.Drawn, in.Price, in.Note, in.Starred, in.Quantity, detailsJSON(in.Details), nullable(in.ForWhom), itemID)
	return err
}

// RemoveItem takes a thing off a list, by the same rules as EditItem
func RemoveItem(ctx context.Context, db *sql.DB, listID string, itemID int64, userID string) error {
	it, err := loadItem(ctx, db, listID, itemID, userID)
	if err != nil {
		return err
	}
	if !it.canEdit(userID) {
		return ErrForbidden
	}
	_, err = db.ExecContext(ctx, `DELETE FROM wishlist_items WHERE id = ?`, itemID)
	return err
}

// AcceptSuggestion makes a giver's idea one of the list's own, added by the admin taking
// it on: it moves out of the friends' ideas and onto the list, keeping who suggested it
// (suggested_by) for the credit, and whoever's getting it still is. An extra (a gift already got off the list) isn't an idea to take on.
func AcceptSuggestion(ctx context.Context, db *sql.DB, listID string, itemID int64, userID string) error {
	it, err := loadItem(ctx, db, listID, itemID, userID)
	if err != nil {
		return err
	}
	if !it.admin || !it.suggestion || it.extra {
		return ErrForbidden
	}
	_, err = db.ExecContext(ctx, `UPDATE wishlist_items SET suggested_by = added_by, added_by = ? WHERE id = ?`, userID, itemID)
	return err
}

// ErrTaken is a claim on something someone else is already getting
var ErrTaken = errors.New("someone's already getting that")

// ClaimItem marks userID as having got a thing: claiming is buying, with nothing in between
func ClaimItem(ctx context.Context, db *sql.DB, listID string, itemID int64, userID string) error {
	it, err := loadItem(ctx, db, listID, itemID, userID)
	if err != nil {
		return err
	}
	if !it.canClaim() {
		return ErrForbidden
	}
	if it.claimedBy == userID {
		return nil
	}
	if ended(it.settings.Date) {
		return errEnded
	}
	// Only if nobody beat them to it
	res, err := db.ExecContext(ctx, `
		UPDATE wishlist_items SET claimed_by = ?, claimed_at = CURRENT_TIMESTAMP, bought_at = CURRENT_TIMESTAMP
		WHERE id = ? AND claimed_by IS NULL`, userID, itemID)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return ErrTaken
	}
	return nil
}

// Unclaim lets go of a thing userID was getting
func Unclaim(ctx context.Context, db *sql.DB, listID string, itemID int64, userID string) error {
	it, err := loadItem(ctx, db, listID, itemID, userID)
	if err != nil {
		return err
	}
	// An extra stays got: whoever posted it takes it off instead
	if it.claimedBy != userID || it.extra {
		return ErrForbidden
	}
	_, err = db.ExecContext(ctx, `
		UPDATE wishlist_items SET claimed_by = NULL, claimed_at = NULL, bought_at = NULL WHERE id = ?`, itemID)
	return err
}

// maxWhich is the longest a giver's "which one" can be
const maxWhich = 120

// GetSome is a giver's "I got some" of a thing, leaving it open for the others: one kind
// of coffee beans, say. It's posted as a gift they got (an extra, so it's kept from the
// list's runners just as those are), pointing at the thing, and named for which one
// they got, or for the thing itself. Anything open can be got some of by anyone who can
// claim it, and a thing they're getting themselves can be turned into some of it, which
// lets go of their claim. It answers with the new gift's id.
func GetSome(ctx context.Context, db *sql.DB, listID string, itemID int64, userID, which string) (int64, error) {
	it, err := loadItem(ctx, db, listID, itemID, userID)
	if err != nil {
		return 0, err
	}
	if !it.canClaim() || it.extra {
		return 0, ErrForbidden
	}
	if ended(it.settings.Date) {
		return 0, errEnded
	}
	if it.claimedBy != "" && it.claimedBy != userID {
		return 0, ErrTaken
	}
	which = strings.TrimSpace(which)
	if len([]rune(which)) > maxWhich {
		return 0, invalid("Say which in %d letters or fewer", maxWhich)
	}
	var count int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM wishlist_items WHERE wishlist_id = ?`, listID).Scan(&count); err != nil {
		return 0, err
	}
	if count >= maxItems {
		return 0, invalid("This list is full")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	// Theirs: they let go of the whole of it. Anyone else's claim since: too late.
	res, err := tx.ExecContext(ctx, `
		UPDATE wishlist_items SET claimed_by = NULL, claimed_at = NULL, bought_at = NULL
		WHERE id = ? AND (claimed_by IS NULL OR claimed_by = ?)`, itemID, userID)
	if err != nil {
		return 0, err
	}
	if n, err := res.RowsAffected(); err != nil {
		return 0, err
	} else if n == 0 {
		return 0, ErrTaken
	}
	// The thing's own picture and link come along when it's the thing itself; a kind of
	// it named keeps the picture only, as the link may be to another kind
	res, err = tx.ExecContext(ctx, `
		INSERT INTO wishlist_items (wishlist_id, name, url, image_url, drawn, for_whom, added_by, extra, of_item,
			claimed_by, claimed_at, bought_at)
		SELECT wishlist_id, COALESCE(NULLIF(?, ''), name), CASE WHEN ? = '' THEN url ELSE '' END, image_url, drawn, for_whom, ?, 1, id,
			?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
		FROM wishlist_items WHERE id = ?`, which, which, userID, userID, itemID)
	if err != nil {
		return 0, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return 0, err
	}
	// Its picture is the thing's: the backfill leaves it be
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO wishlist_image_searches (item_id, provider, found, searched_at)
		VALUES (?, '', ?, CURRENT_TIMESTAMP)`, id, personChose); err != nil {
		return 0, err
	}
	return id, tx.Commit()
}
