package mission

import (
	"path/filepath"
	"strings"
	"time"

	"crow-core/contract"
)

// ReplyOpen answers a mission that asked something but has no row the owner can answer
// (item_461): done (straight-through, its report asked questions), failed, or waiting
// on an incident (a report that did not parse, a budget or usage-limit park). The rule
// matches replyable in Nest (tools/nest/src/data/state.ts). The words go to answers.vN.md of the last run's
// version with the verb msg, and the mission is queued to resume with them.
func (env Env) ReplyOpen(ref string, words []string, surface string, version int) (InboxAnswer, error) {
	res := InboxAnswer{Verb: "msg", Validations: []string{}, Dropped: []string{}}
	if err := checkSurface(surface); err != nil {
		return res, err
	}
	m, err := env.find(ref)
	if err != nil {
		return res, err
	}
	switch m.State {
	case "done", "failed":
	case "waiting":
		if m.Incident == "" {
			return res, failf(ErrConflict, "%s waits with no incident; nothing to reply to", m.ID)
		}
		open, err := env.Inbox(false)
		if err != nil {
			return res, err
		}
		for _, it := range open {
			if it.Mission == m.ID && it.Type != "fyi" {
				return res, failf(ErrConflict, "%s waits on %s; answer that row", m.ID, it.ID)
			}
		}
	default:
		return res, failf(ErrConflict, "%s is %s; a reply needs a done, failed or parked mission", m.ID, m.State)
	}
	// A report that did not parse never bumps the mission version: the last run's counts.
	n := m.Version
	if r := lastRun(m); r != nil && r.Version > n {
		n = r.Version
	}
	if n < 1 {
		return res, failf(ErrConflict, "%s has no run to answer", m.ID)
	}
	if version > 0 && version != n {
		return res, failf(ErrConflict, "%s: answered from v%d, the mission is at v%d", m.ID, version, n)
	}
	var clean []string
	for _, w := range words {
		if w = strings.Join(strings.Fields(w), " "); w != "" {
			clean = append(clean, w)
		}
	}
	if len(clean) == 0 {
		return res, failf(ErrInvalid, "%s: empty reply", m.ID)
	}
	dir := filepath.Join(env.Store.Root(), m.ID)
	points, err := readPoints(filepath.Join(dir, AnswersFile(n)))
	if err != nil {
		return res, err
	}
	points = append(points, clean...)
	ts := env.Now().Format(time.RFC3339)
	if err := writeAnswers(dir, m.ID, n, "msg", surface, ts, points); err != nil {
		return res, err
	}
	res.File, res.Points = AnswersFile(n), len(points)
	// No row: the event names the answers file, which also closes an open FYI row of v<n>.
	ad := contract.AnswerData{File: res.File, Verb: "msg", Surface: &surface}
	if err := env.append(m.ID, "owner", "answer", ts, ad); err != nil {
		return res, err
	}
	return env.moveAfter(m, res, "queued", "answered: msg")
}
