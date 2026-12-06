package wishlist

import (
	"context"
	"errors"
	"testing"
)

func TestItemQuestions(t *testing.T) {
	ctx := context.Background()
	db := newDB(t)
	// ann's list, seen by her friends bo and dee; nothing about it is a surprise to her
	id := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeEverything}, Items: []ItemInput{{Name: "sweater"}}})
	itemID := mustGet(t, db, id, "ann").Items[0].ID

	// Whoever runs the thing answers about it; they don't ask
	if err := AskQuestion(ctx, db, id, itemID, "ann", "which size?"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("ann asking: %v", err)
	}
	if err := AskQuestion(ctx, db, id, itemID, "bo", "   "); err == nil {
		t.Fatal("an empty question went through")
	}
	if err := AskQuestion(ctx, db, id, itemID, "bo", "  which size?  "); err != nil {
		t.Fatal(err)
	}

	// Everyone who sees the thing sees the question, and who asked
	for _, who := range []string{"ann", "bo", "dee"} {
		qs := mustGet(t, db, id, who).Items[0].Questions
		if len(qs) != 1 || qs[0].Question != "which size?" || qs[0].AskedBy == nil || qs[0].AskedBy.ID != "bo" || qs[0].Answer != "" || qs[0].Mine != (who == "bo") {
			t.Fatalf("%s sees %+v", who, qs)
		}
	}
	qID := mustGet(t, db, id, "bo").Items[0].Questions[0].ID

	// Only its runner answers it
	if err := AnswerQuestion(ctx, db, id, itemID, qID, "dee", "M"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("dee answering: %v", err)
	}
	if err := AnswerQuestion(ctx, db, id, itemID, qID, "ann", " M, the navy one "); err != nil {
		t.Fatal(err)
	}
	if got := mustGet(t, db, id, "dee").Items[0].Questions[0].Answer; got != "M, the navy one" {
		t.Fatalf("dee sees answer %q", got)
	}

	// Someone else can't take bo's question back; bo can, and so can ann
	if err := RemoveQuestion(ctx, db, id, itemID, qID, "dee"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("dee removing: %v", err)
	}
	if err := RemoveQuestion(ctx, db, id, itemID, qID, "bo"); err != nil {
		t.Fatal(err)
	}
	if qs := mustGet(t, db, id, "ann").Items[0].Questions; len(qs) != 0 {
		t.Fatalf("still there: %+v", qs)
	}
	if err := AskQuestion(ctx, db, id, itemID, "dee", "what color?"); err != nil {
		t.Fatal(err)
	}
	qID = mustGet(t, db, id, "ann").Items[0].Questions[0].ID
	if err := RemoveQuestion(ctx, db, id, itemID, qID, "ann"); err != nil {
		t.Fatal(err)
	}

	// A question that isn't on this thing isn't there
	if err := AnswerQuestion(ctx, db, id, itemID, 9999, "ann", "M"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("answering nothing: %v", err)
	}

	// On a list that's a surprise to ann, she sees the question but not who asked
	surprise := mustCreate(t, db, NewList{Settings: settings(KindMe, VisibleFriends), AdminSees: AdminSees{"ann": SeeNothing}, Items: []ItemInput{{Name: "kite"}}})
	kite := mustGet(t, db, surprise, "ann").Items[0].ID
	if err := AskQuestion(ctx, db, surprise, kite, "bo", "what color?"); err != nil {
		t.Fatal(err)
	}
	if q := mustGet(t, db, surprise, "ann").Items[0].Questions[0]; q.AskedBy != nil || q.Question != "what color?" {
		t.Fatalf("ann sees %+v", q)
	}
	if q := mustGet(t, db, surprise, "dee").Items[0].Questions[0]; q.AskedBy == nil || q.AskedBy.ID != "bo" {
		t.Fatalf("dee sees %+v", q)
	}
}
