package wishlist

import (
	"context"
	"database/sql"
	"strings"
	"unicode/utf8"

	"drawer-service-backend/internal/db/models"
)

// Givers' own questions about a thing ("which size?"), for its runners to answer. Everyone
// who can see the thing sees its questions and their answers, so one answer does for every
// giver. Unanswered ones join the runners' questions to answer.

const (
	maxQuestionLen     = 200
	maxAnswerLen       = 300
	maxQuestionsOnItem = 30
)

// AskedQuestion is one question about a thing, as anyone who sees the thing sees it
type AskedQuestion struct {
	ID       int64  `json:"id"`
	Question string `json:"question"`
	// Who asked: nil for whoever runs a list that's a surprise to them, as asking about a
	// thing gives away who might be getting it
	AskedBy *models.User `json:"askedBy"`
	// '' until it's answered
	Answer string `json:"answer"`
	// You asked it: you can take it back
	Mine bool `json:"mine"`
}

// questionsFor fills in each item's questions, in the order they were asked. hideAskers
// leaves out who asked, but for your own.
func questionsFor(ctx context.Context, q querier, listID, userID string, hideAskers bool, items []Item) error {
	at := map[int64]int{}
	for i := range items {
		items[i].Questions = []AskedQuestion{}
		at[items[i].ID] = i
	}
	rows, err := q.QueryContext(ctx, `
		SELECT q.id, q.item_id, q.question, q.answer, `+userColumns+`
		FROM wishlist_item_questions q
		JOIN wishlist_items i ON i.id = q.item_id
		JOIN users u ON u.id = q.asked_by
		WHERE i.wishlist_id = ?
		ORDER BY q.id`, listID)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var aq AskedQuestion
		var itemID int64
		var asker models.User
		if err := rows.Scan(append([]any{&aq.ID, &itemID, &aq.Question, &aq.Answer}, userFields(&asker)...)...); err != nil {
			return err
		}
		// A thing kept from this person (a suggestion, say) keeps its questions with it
		i, ok := at[itemID]
		if !ok {
			continue
		}
		aq.Mine = asker.ID == userID
		if aq.Mine || !hideAskers {
			aq.AskedBy = &asker
		}
		items[i].Questions = append(items[i].Questions, aq)
	}
	return rows.Err()
}

// cleanTyped trims what was typed and checks it isn't empty or too long
func cleanTyped(s string, max int, what string) (string, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return "", invalid("Type a %s first", what)
	}
	if utf8.RuneCountInString(s) > max {
		return "", invalid("That %s is too long", what)
	}
	return s, nil
}

// AskQuestion asks a thing's runners something about it. Givers ask; whoever can change a
// thing answers about it instead.
func AskQuestion(ctx context.Context, db *sql.DB, listID string, itemID int64, userID, question string) error {
	it, err := loadItem(ctx, db, listID, itemID, userID)
	if err != nil {
		return err
	}
	if it.canEdit(userID) || it.admin {
		return ErrForbidden
	}
	if ended(it.settings.Date) {
		return errEnded
	}
	question, err = cleanTyped(question, maxQuestionLen, "question")
	if err != nil {
		return err
	}
	var count int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM wishlist_item_questions WHERE item_id = ?`, itemID).Scan(&count); err != nil {
		return err
	}
	if count >= maxQuestionsOnItem {
		return invalid("That's a lot of questions already")
	}
	_, err = db.ExecContext(ctx, `
		INSERT INTO wishlist_item_questions (item_id, asked_by, question) VALUES (?, ?, ?)`, itemID, userID, question)
	return err
}

// question is who asked a question on itemID, or ErrNotFound
func questionAsker(ctx context.Context, db *sql.DB, itemID, questionID int64) (string, error) {
	var askedBy string
	err := db.QueryRowContext(ctx, `
		SELECT asked_by FROM wishlist_item_questions WHERE id = ? AND item_id = ?`, questionID, itemID).Scan(&askedBy)
	if err == sql.ErrNoRows {
		return "", ErrNotFound
	}
	return askedBy, err
}

// AnswerQuestion answers a question about a thing, or changes its answer: whoever can
// change the thing answers for it
func AnswerQuestion(ctx context.Context, db *sql.DB, listID string, itemID, questionID int64, userID, answer string) error {
	it, err := loadItem(ctx, db, listID, itemID, userID)
	if err != nil {
		return err
	}
	if !it.canEdit(userID) {
		return ErrForbidden
	}
	if _, err := questionAsker(ctx, db, itemID, questionID); err != nil {
		return err
	}
	answer, err = cleanTyped(answer, maxAnswerLen, "answer")
	if err != nil {
		return err
	}
	_, err = db.ExecContext(ctx, `
		UPDATE wishlist_item_questions SET answer = ?, answered_by = ?, answered_at = CURRENT_TIMESTAMP WHERE id = ?`,
		answer, userID, questionID)
	return err
}

// RemoveQuestion takes a question back (whoever asked it) or clears it away (whoever
// answers for the thing)
func RemoveQuestion(ctx context.Context, db *sql.DB, listID string, itemID, questionID int64, userID string) error {
	it, err := loadItem(ctx, db, listID, itemID, userID)
	if err != nil {
		return err
	}
	askedBy, err := questionAsker(ctx, db, itemID, questionID)
	if err != nil {
		return err
	}
	if askedBy != userID && !it.canEdit(userID) {
		return ErrForbidden
	}
	_, err = db.ExecContext(ctx, `DELETE FROM wishlist_item_questions WHERE id = ?`, questionID)
	return err
}
