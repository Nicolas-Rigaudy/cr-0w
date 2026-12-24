package api

import (
	"cmp"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"crow-core/internal/ops"
	"crow-core/internal/queue"
)

// Queue actions of the Ops panel (item_190): routines run now, pause and resume through
// bin/crow-routine; AFK jobs are read, edited and skipped in <state>/afk.
func (s *Server) routeQueue(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/routines/{unit}/{verb}", s.routine)
	mux.HandleFunc("GET /api/afk", s.afkRead)
	mux.HandleFunc("PUT /api/afk", s.afkSave)
	mux.HandleFunc("POST /api/afk/skip", s.afkSkip)
	mux.HandleFunc("GET /api/queue/preview", s.queuePreview)
}

// QueuePreview is GET /api/queue/preview?project=P[&when=now|next|tonight|daily][&at=HH:MM][&account=A]
// (item_453, item_443): the account and expected start that choice of POST /api/queue would get.
// when defaults to next; now starts past the slot and 5h window limits.
type QueuePreview struct {
	Project       string `json:"project"`
	Account       string `json:"account,omitempty"`
	ExpectedStart string `json:"expected_start,omitempty"`
	Reason        string `json:"reason,omitempty"`
}

func (s *Server) queuePreview(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	project := q.Get("project")
	if err := s.project(project); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	st, ok := s.queueStore()
	if !ok {
		fail(w, http.StatusServiceUnavailable, "no state dir: the queue is off")
		return
	}
	now, pick := s.o.Now(), cmp.Or(q.Get("when"), queue.Next)
	c := ops.Candidate{Project: project, Account: q.Get("account"), Now: pick == queue.Now}
	if err := s.account(c.Account); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	var err error
	if c.NotBefore, err = st.NotBefore(pick, q.Get("at"), now); err != nil {
		code := http.StatusBadRequest
		if pick == queue.Tonight { // the window of local/schedule.json does not read
			code = http.StatusInternalServerError
		}
		fail(w, code, err.Error())
		return
	}
	in, _, _, err := s.opsInput(now, nil, true)
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	entries, err := st.List()
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	in.Ahead = aheadOf(entries, now)
	e := ops.Preview(in, c)
	out := QueuePreview{Project: project, Account: e.Account, Reason: e.Note}
	if !e.Start.IsZero() {
		out.ExpectedStart = e.Start.Format(time.RFC3339)
	}
	writeJSON(w, http.StatusOK, out)
}

// aheadOf is the queued runs that go before a new manual start: the due ones, without the auto
// ones and the sessions, which take no run slot.
func aheadOf(entries []queue.Entry, now time.Time) []ops.Launch {
	var out []ops.Launch
	for _, e := range entries {
		if e.By == queue.Auto || e.Kind == "session" || e.Failed != "" || !e.Actionable(now) {
			continue
		}
		out = append(out, ops.Launch{ID: e.ID, Kind: "run", Project: e.Project, Account: e.Account,
			Task: cmp.Or(e.Title, launchName(e.Argv))})
	}
	return out
}

var reUnit = regexp.MustCompile(`^crow-[a-z0-9-]+\.timer$`)

// RoutineRun is the optional body of POST /api/routines/{unit}/run: Account runs the
// routine once on that account; empty keeps the unit's own pick.
type RoutineRun struct {
	Account string `json:"account,omitempty"`
}

func (s *Server) routine(w http.ResponseWriter, r *http.Request) {
	var b RoutineRun
	if !decode(w, r, &b, true) {
		return
	}
	unit, verb := r.PathValue("unit"), r.PathValue("verb")
	if !reUnit.MatchString(unit) || (verb != "run" && verb != "pause" && verb != "resume") {
		fail(w, http.StatusNotFound, fmt.Sprintf("no routine action %s %s", verb, unit))
		return
	}
	if b.Account != "" && verb != "run" {
		fail(w, http.StatusBadRequest, "account only applies to run")
		return
	}
	if err := s.account(b.Account); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	args := []string{verb, unit}
	if b.Account != "" {
		args = append(args, "--account", b.Account)
	}
	s.runAction(w, LiveAction{Action: "routine_" + verb, Target: unit, Account: b.Account}, nil, "crow-routine", args...)
	s.Refresh("jobs")
}

// AFKJob is the body of GET and PUT /api/afk?id=<job>.
type AFKJob struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

var reAFK = regexp.MustCompile(`^(queued/)?job-[A-Za-z0-9._-]+\.md$`)

// afkPath is the job file of id under <state>/afk, "" when id is not a job file name.
func (s *Server) afkPath(id string) string {
	if s.o.StateDir == "" || !reAFK.MatchString(id) || strings.Contains(id, "..") {
		return ""
	}
	return filepath.Join(s.o.StateDir, "afk", filepath.FromSlash(id))
}

func (s *Server) afkRead(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("id")
	p := s.afkPath(id)
	b, err := os.ReadFile(p)
	if p == "" || err != nil {
		fail(w, http.StatusNotFound, fmt.Sprintf("no AFK job %q", id))
		return
	}
	writeJSON(w, http.StatusOK, AFKJob{ID: id, Text: string(b)})
}

func (s *Server) afkSave(w http.ResponseWriter, r *http.Request) {
	var body AFKJob
	if !decode(w, r, &body, false) {
		return
	}
	p := s.afkPath(body.ID)
	if _, err := os.Stat(p); p == "" || err != nil {
		fail(w, http.StatusNotFound, fmt.Sprintf("no AFK job %q", body.ID))
		return
	}
	if strings.TrimSpace(body.Text) == "" {
		fail(w, http.StatusBadRequest, "empty job text")
		return
	}
	s.fileAction(w, LiveAction{Action: "afk_edit", Target: body.ID}, func() (string, error) {
		tmp := p + ".tmp"
		if err := os.WriteFile(tmp, []byte(body.Text), 0o600); err != nil {
			return "", err
		}
		return "saved " + body.ID, os.Rename(tmp, p)
	})
}

// afkSkip moves the job to <state>/afk/superseded/ and drops its queue entry.
func (s *Server) afkSkip(w http.ResponseWriter, r *http.Request) {
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	id := r.URL.Query().Get("id")
	p := s.afkPath(id)
	if _, err := os.Stat(p); p == "" || err != nil {
		fail(w, http.StatusNotFound, fmt.Sprintf("no AFK job %q", id))
		return
	}
	s.fileAction(w, LiveAction{Action: "afk_skip", Target: id}, func() (string, error) {
		dir := filepath.Join(s.o.StateDir, "afk")
		if err := os.MkdirAll(filepath.Join(dir, "superseded"), 0o700); err != nil {
			return "", err
		}
		if err := os.Rename(p, filepath.Join(dir, "superseded", filepath.Base(p))); err != nil {
			return "", err
		}
		return "skipped " + id, queue.NewStore(s.o.StateDir).DropJob(id)
	})
}

// fileAction runs a file change of the owner, logs it like a live action and replies with it.
func (s *Server) fileAction(w http.ResponseWriter, ev LiveAction, do func() (string, error)) {
	ev.TS, ev.Actor, ev.Surface = s.o.Now().UTC().Format("2006-01-02T15:04:05Z07:00"), "owner", Surface
	msg, err := do()
	if err != nil {
		ev.Code, ev.Message = 2, err.Error()
	} else {
		ev.OK, ev.Message = true, msg
	}
	if lerr := s.logAction(ev); lerr != nil {
		fail(w, http.StatusInternalServerError, "action ran but was not logged: "+lerr.Error())
		return
	}
	code := http.StatusOK
	if !ev.OK {
		code = http.StatusInternalServerError
	}
	writeJSON(w, code, ev)
}
