package workspace

import (
	"context"
	"database/sql"
	"net/http"
	"slices"
	"strings"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// The quiz is a few questions about the couple, which they write themselves.
// A household answers each one once. Guests are sent the right answer only
// after they have given theirs.

const (
	maxCoupleQuestions = 5
	maxCoupleOptions   = 4
)

type coupleQuestion struct {
	ID       string   `json:"id"`
	Question string   `json:"question"`
	Options  []string `json:"options"`
	// Answer is the right option, or -1 when nobody knows yet.
	Answer int `json:"answer"`
	// Note is what guests read after answering.
	Note string `json:"note"`
}

func cleanCoupleQuiz(quiz []coupleQuestion) bool {
	if len(quiz) > maxCoupleQuestions {
		return false
	}
	seen := make(map[string]bool, len(quiz))
	for i := range quiz {
		q := &quiz[i]
		q.ID = strings.ToLower(q.ID)
		if !workspaceUUID.MatchString(q.ID) || seen[q.ID] || !cleanText(&q.Question, 120, false) || q.Question == "" || !cleanText(&q.Note, 160, false) ||
			len(q.Options) < 2 || len(q.Options) > maxCoupleOptions || q.Answer < -1 || q.Answer >= len(q.Options) {
			return false
		}
		seen[q.ID] = true
		for j := range q.Options {
			if !cleanText(&q.Options[j], 60, false) || q.Options[j] == "" {
				return false
			}
		}
	}
	return true
}

// guestQuestion is a question as one household sees it. The last four fields
// stay empty until it has answered.
type guestQuestion struct {
	ID       string   `json:"id"`
	Question string   `json:"question"`
	Options  []string `json:"options"`
	Choice   *int     `json:"choice,omitempty"`
	Answer   *int     `json:"answer,omitempty"`
	Note     string   `json:"note,omitempty"`
	// Families is how many households chose each option.
	Families []int `json:"families,omitempty"`
}

func loadCoupleQuiz(ctx context.Context, db workspaceRowsQueryer, wedding, link string, quiz []coupleQuestion) ([]guestQuestion, error) {
	type tally struct {
		question         string
		choice, families int
		mine             bool
	}
	tallies, err := queryWorkspace(ctx, db, func(row *sql.Rows, t *tally) error {
		return row.Scan(&t.question, &t.choice, &t.families, &t.mine)
	}, `SELECT question_id,choice,count(*),bool_or(link_id=$2) FROM wedding_couple_answers
		WHERE wedding_id=$1 GROUP BY question_id,choice`, wedding, link)
	if err != nil {
		return nil, err
	}
	questions := make([]guestQuestion, 0, len(quiz))
	for _, q := range quiz {
		question := guestQuestion{ID: q.ID, Question: q.Question, Options: q.Options}
		families := make([]int, len(q.Options))
		for _, t := range tallies {
			if t.question != q.ID {
				continue
			}
			if t.choice < len(families) {
				families[t.choice] = t.families
			}
			if t.mine {
				question.Choice = &t.choice
			}
		}
		if question.Choice != nil {
			question.Answer, question.Note, question.Families = &q.Answer, q.Note, families
		}
		questions = append(questions, question)
	}
	return questions, nil
}

func (a *workspaceHTTP) guestCoupleAnswer(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Token, ID string
		// Absent is an error, not the first option.
		Choice *int
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	ctx := r.Context()
	var result struct {
		Quiz    []guestQuestion `json:"quiz"`
		Contest *coupleContest  `json:"contest,omitempty"`
	}
	err := a.coupleGuestAction(w, r, input.Token, func(tx *sql.Tx, wedding, link string, page couplePage) error {
		at := slices.IndexFunc(page.Quiz, func(q coupleQuestion) bool { return q.ID == input.ID })
		if at < 0 {
			return errWorkspaceNotFound
		}
		if input.Choice == nil || *input.Choice < 0 || *input.Choice >= len(page.Quiz[at].Options) {
			return errWorkspaceInput
		}
		// The first answer stands, whoever in the household gave it.
		_, err := tx.ExecContext(ctx, `INSERT INTO wedding_couple_answers (wedding_id,link_id,question_id,choice)
			VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, wedding, link, input.ID, *input.Choice)
		if err == nil {
			result.Quiz, err = loadCoupleQuiz(ctx, tx, wedding, link, page.Quiz)
		}
		if err == nil && page.Contest {
			result.Contest, err = loadCoupleContest(ctx, tx, wedding, link)
		}
		return err
	})
	if err == nil {
		httpx.Reply(w, http.StatusOK, result)
	}
}
