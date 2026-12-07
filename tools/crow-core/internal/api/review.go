package api

// Review routes (item_299): the crow-review-run flow for Nest, one route per subcommand.
// An MR is its registry remote and number, as the rows of the mrs section carry them.

import (
	"encoding/json"
	"errors"
	"net/http"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// ReviewRef names one MR or PR: the registry remote (group/name) and its number.
type ReviewRef struct {
	Repo   string `json:"repo"`
	Number int    `json:"number"`
}

// ReviewStart is the body of POST /api/reviews/start.
type ReviewStart struct {
	ReviewRef
	Mode   string `json:"mode,omitempty"`
	Branch string `json:"branch,omitempty"`
	// Account pins the review run to one allowed account; empty lets crow-runs pick.
	Account string `json:"account,omitempty"`
}

// ReviewDecide is the body of POST /api/reviews/decide.
type ReviewDecide struct {
	ReviewRef
	Finding  string `json:"finding"`
	Decision string `json:"decision"`
	Note     string `json:"note,omitempty"`
}

// ReviewAct is the body of POST /api/reviews/act. Hash is the one actions showed.
type ReviewAct struct {
	ReviewRef
	ID   string `json:"id"`
	Hash string `json:"hash"`
}

// reviewStates maps a Nest decision to the crow-review-run state.
var reviewStates = map[string]string{
	"accept": "accepted", "refuse": "refused", "edit": "edited", "chat": "chat", "pending": "pending",
}

var (
	repoRe   = regexp.MustCompile(`^[A-Za-z0-9_.][A-Za-z0-9_.-]*(/[A-Za-z0-9_.][A-Za-z0-9_.-]*)+$`)
	branchRe = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9._/+-]{0,199}$`)
	reviewID = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`)
	hashRe   = regexp.MustCompile(`^[0-9a-f]{6,64}$`)
)

// ReviewScript is the script behind the review routes.
const ReviewScript = "crow-review-run"

func (s *Server) routeReview(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/reviews", s.reviewShow)
	mux.HandleFunc("POST /api/reviews/start", s.reviewStart)
	mux.HandleFunc("POST /api/reviews/decide", s.reviewDecide)
	mux.HandleFunc("POST /api/reviews/apply", s.reviewApply)
	mux.HandleFunc("POST /api/reviews/actions", s.reviewActions)
	mux.HandleFunc("POST /api/reviews/act", s.reviewAct)
	mux.HandleFunc("POST /api/reviews/commit", s.reviewCommit)
}

func (ref ReviewRef) check() string {
	if !repoRe.MatchString(ref.Repo) || strings.Contains(ref.Repo, "..") {
		return "repo: expects the registry remote group/name"
	}
	if ref.Number < 1 {
		return "number: expects the MR number"
	}
	return ""
}

func (ref ReviewRef) args(cmd string) []string {
	return []string{cmd, ref.Repo, strconv.Itoa(ref.Number)}
}

// reviewShow answers crow-mrs show: files, threads, findings, review run, apply and mode.
// The forge part comes from the cache while the MR head is unchanged (review_cache.go).
func (s *Server) reviewShow(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	n, err := strconv.Atoi(strings.TrimLeft(q.Get("number"), "!#"))
	if err != nil {
		n = 0
	}
	ref := ReviewRef{Repo: q.Get("repo"), Number: n}
	if msg := ref.check(); msg != "" {
		fail(w, http.StatusBadRequest, msg)
		return
	}
	if s.o.Script == nil {
		fail(w, http.StatusServiceUnavailable, "no script runner (CROW_ENGINE unset)")
		return
	}
	target, key := ref.target(), s.mrKey(ref)
	forge, gen, hit := s.forge.get(target, key)
	if !hit {
		var err error
		if forge, err = s.scriptObject("crow-mrs", append(ref.args("show"), "--forge")...); err != nil {
			fail(w, scriptStatus(err), err.Error())
			return
		}
		s.forge.put(target, key, gen, forge)
	}
	local, err := s.scriptObject("crow-mrs", append(ref.args("show"), "--local")...)
	if err != nil {
		fail(w, scriptStatus(err), err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(mergeShow(forge, local))
}

func (s *Server) reviewStart(w http.ResponseWriter, r *http.Request) {
	var b ReviewStart
	if !decode(w, r, &b, false) {
		return
	}
	if msg := b.check(); msg != "" {
		fail(w, http.StatusBadRequest, msg)
		return
	}
	args := b.args("start")
	switch b.Mode {
	case "":
	case "peer", "self", "threads":
		args = append(args, "--mode", b.Mode)
	default:
		fail(w, http.StatusBadRequest, "mode: peer, self or threads")
		return
	}
	if b.Branch != "" {
		if !branchRe.MatchString(b.Branch) || strings.Contains(b.Branch, "..") {
			fail(w, http.StatusBadRequest, "branch: not a branch name")
			return
		}
		args = append(args, "--branch", b.Branch)
	}
	if err := s.account(b.Account); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if b.Account != "" {
		args = append(args, "--account", b.Account)
	}
	ev := LiveAction{Action: "review_start", Target: b.target(), Text: b.Mode, Account: b.Account}
	s.reviewRun(w, ev, nil, args...)
}

func (s *Server) reviewDecide(w http.ResponseWriter, r *http.Request) {
	var b ReviewDecide
	if !decode(w, r, &b, false) {
		return
	}
	if msg := b.check(); msg != "" {
		fail(w, http.StatusBadRequest, msg)
		return
	}
	if !reviewID.MatchString(b.Finding) {
		fail(w, http.StatusBadRequest, "finding: expects a finding id")
		return
	}
	state, ok := reviewStates[b.Decision]
	if !ok {
		fail(w, http.StatusBadRequest, "decision: accept, refuse, edit, chat or pending")
		return
	}
	args := append(b.args("decide"), b.Finding, state)
	if b.Note != "" {
		args = append(args, "--note="+b.Note)
	}
	ev := LiveAction{Action: "review_decide", Target: b.target() + " " + b.Finding, Text: state}
	if b.Note != "" {
		ev.Text += ": " + b.Note
	}
	s.reviewRun(w, ev, nil, args...)
}

func (s *Server) reviewApply(w http.ResponseWriter, r *http.Request) {
	var b ReviewRef
	if !decode(w, r, &b, false) {
		return
	}
	if msg := b.check(); msg != "" {
		fail(w, http.StatusBadRequest, msg)
		return
	}
	s.reviewRun(w, LiveAction{Action: "review_apply", Target: b.target()}, nil, b.args("apply")...)
}

// reviewActions lists the pending push and post actions, each with its text, command and hash.
func (s *Server) reviewActions(w http.ResponseWriter, r *http.Request) {
	var b ReviewRef
	if !decode(w, r, &b, false) {
		return
	}
	if msg := b.check(); msg != "" {
		fail(w, http.StatusBadRequest, msg)
		return
	}
	s.reviewJSON(w, ReviewScript, b.args("actions")...)
}

// reviewCommit shows the review commit before its push: files, patch, warnings and the push action.
func (s *Server) reviewCommit(w http.ResponseWriter, r *http.Request) {
	var b ReviewRef
	if !decode(w, r, &b, false) {
		return
	}
	if msg := b.check(); msg != "" {
		fail(w, http.StatusBadRequest, msg)
		return
	}
	s.reviewJSON(w, ReviewScript, b.args("commit")...)
}

// reviewAct runs one action. It needs the hash actions showed: the script refuses a changed one.
func (s *Server) reviewAct(w http.ResponseWriter, r *http.Request) {
	var b ReviewAct
	if !decode(w, r, &b, false) {
		return
	}
	if msg := b.check(); msg != "" {
		fail(w, http.StatusBadRequest, msg)
		return
	}
	if !reviewID.MatchString(b.ID) {
		fail(w, http.StatusBadRequest, "id: expects an action id from actions")
		return
	}
	if !hashRe.MatchString(b.Hash) {
		fail(w, http.StatusBadRequest, "hash: required, the hash actions showed")
		return
	}
	args := append(b.args("act"), b.ID, "--hash", b.Hash)
	// An act may post a comment, reply, resolve or push: the next open reads the forge again.
	drop := func() { s.forge.drop(b.target()) }
	s.reviewRun(w, LiveAction{Action: "review_act", Target: b.target() + " " + b.ID, Text: b.Hash}, drop, args...)
}

func (ref ReviewRef) target() string {
	return ref.Repo + "!" + strconv.Itoa(ref.Number)
}

// scriptStatus is the reply status of a failed script: 409 for a refusal (exit 1), 502 otherwise.
func scriptStatus(err error) int {
	var ee *exec.ExitError
	if errors.As(err, &ee) && ee.ExitCode() == 1 {
		return http.StatusConflict
	}
	return http.StatusBadGateway
}

// reviewJSON runs a read subcommand and answers its JSON as is, or its error text.
func (s *Server) reviewJSON(w http.ResponseWriter, name string, args ...string) {
	if s.o.Script == nil {
		fail(w, http.StatusServiceUnavailable, "no script runner (CROW_ENGINE unset)")
		return
	}
	out, err := s.o.Script(nil, name, args...)
	if err != nil {
		fail(w, scriptStatus(err), err.Error())
		return
	}
	if !json.Valid(out) {
		fail(w, http.StatusBadGateway, name+" "+args[0]+": no JSON reply")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(out)
}

// reviewRun runs a write subcommand, logs it to the action log and answers the log line:
// 200 with the script's last line, 409 when it refused (exit 1), 502 when it failed.
// after runs once the script returned, whatever its result, before the reply.
func (s *Server) reviewRun(w http.ResponseWriter, ev LiveAction, after func(), args ...string) {
	ev.TS, ev.Actor, ev.Surface = s.o.Now().UTC().Format(time.RFC3339), "owner", Surface
	if s.o.Script == nil {
		fail(w, http.StatusServiceUnavailable, "no script runner (CROW_ENGINE unset)")
		return
	}
	out, err := s.o.Script(nil, ReviewScript, args...)
	if after != nil {
		after()
	}
	status := http.StatusOK
	if err == nil {
		ev.OK, ev.Message = true, strings.TrimSpace(string(tailLine(out)))
	} else {
		status, ev.Message = scriptStatus(err), err.Error()
		ev.Code = 2
		if status == http.StatusConflict {
			ev.Code = 1
		}
	}
	if lerr := s.logAction(ev); lerr != nil {
		fail(w, http.StatusInternalServerError, "action ran but was not logged: "+lerr.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(ev)
}
