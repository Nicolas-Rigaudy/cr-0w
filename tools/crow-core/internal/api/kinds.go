package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"path/filepath"
	"slices"
	"strconv"
	"sync"
	"time"

	"crow-core/internal/scorecard"
)

// kindsTTL is how long one run history answers.
const kindsTTL = time.Minute

// maxKindDays is the longest ?days: crow-runs asks cdx for 30 days of results.
const maxKindDays = 30

// runHistory is the last `crow-runs history`, shared by the endpoint and the weekly note.
type runHistory struct {
	mu   sync.Mutex
	at   time.Time
	runs []scorecard.Run
}

// kinds answers GET /api/state/kinds?project=<p>&days=7 or ?week=YYYY-Www (item_496). It is no
// state section: GET /api/state never pays for the run history.
func (s *Server) kinds(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	from, to, err := kindsWindow(s.o.Now(), q.Get("days"), q.Get("week"))
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	c, err := s.KindCard(q.Get("project"), from, to)
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	c.Week = q.Get("week")
	// The window moves with the clock: it is left out of the version.
	reply(w, r, hash([]any{c.Project, c.Week, c.Kinds, c.UnmatchedFixes}), c)
}

func kindsWindow(now time.Time, days, week string) (from, to time.Time, err error) {
	if week != "" {
		if days != "" {
			return from, to, badParam{"days and week are exclusive"}
		}
		if from, err = isoWeek(week, now.Location()); err != nil {
			return from, to, err
		}
		return from, from.AddDate(0, 0, 7), nil
	}
	n := 7
	if days != "" {
		if n, err = strconv.Atoi(days); err != nil || n < 1 || n > maxKindDays {
			return from, to, badParam{fmt.Sprintf("days must be 1 to %d", maxKindDays)}
		}
	}
	return now.AddDate(0, 0, -n), now, nil
}

// KindCard counts the work per kind started from from up to to; an empty project means all.
func (s *Server) KindCard(project string, from, to time.Time) (scorecard.Card, error) {
	runs, err := s.runHistory()
	if err != nil {
		return scorecard.Card{}, err
	}
	s.mu.Lock()
	err = s.syncStore()
	missions := slices.Clone(s.storeMissions())
	s.mu.Unlock()
	if err != nil {
		return scorecard.Card{}, err
	}
	retro, err := scorecard.RetroCorrections(s.o.StateDir)
	if err != nil {
		return scorecard.Card{}, err
	}
	rule, err := scorecard.LoadRule(filepath.Join(s.o.Home, scorecard.PolicyFile))
	if err != nil && s.o.Logf != nil {
		s.o.Logf("kind scorecard: %v; using the defaults", err)
	}
	return scorecard.Build(scorecard.Input{Project: project, From: from, To: to, Missions: missions,
		Events: scorecard.Events(s.o.Env.Store.Root()), Runs: runs, Retro: retro, Rule: rule})
}

func (s *Server) runHistory() ([]scorecard.Run, error) {
	h := &s.history
	h.mu.Lock()
	defer h.mu.Unlock()
	if !h.at.IsZero() && s.o.Now().Sub(h.at) < kindsTTL {
		return h.runs, nil
	}
	if s.o.Script == nil {
		return nil, errors.New("no script runner (CROW_ENGINE unset)")
	}
	out, err := s.o.Script(nil, "crow-runs", "history")
	if err != nil {
		return nil, err
	}
	var d struct {
		Runs []scorecard.Run `json:"runs"`
	}
	if err := json.Unmarshal(out, &d); err != nil {
		return nil, fmt.Errorf("crow-runs history: %w", err)
	}
	h.at, h.runs = s.o.Now(), d.Runs
	return h.runs, nil
}
