package api

// Actions on live Claude sessions, dispatch runs and Today mail (item_170). Each route
// checks its target against the section the owner sees, runs the same bin/ script as
// the deck, appends one line to the core action log and refreshes the touched section
// at once. guard has already checked the owner login, the CSRF header and the origin.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"crow-core/contract"
)

// Script runs bin/<name> with args and extra environment and returns its stdout. A
// non-zero exit returns the stdout it printed with an error carrying the end of stderr.
type Script func(env []string, name string, args ...string) ([]byte, error)

// LiveAction is one line of the core action log (live-action.schema.json) and the reply
// of every live route.
type LiveAction struct {
	TS      string `json:"ts"`
	Actor   string `json:"actor"`
	Surface string `json:"surface"`
	Action  string `json:"action"`
	Target  string `json:"target"`
	Text    string `json:"text,omitempty"`
	Account string `json:"account,omitempty"`
	Project string `json:"project,omitempty"`
	// TextHash is the hash of the text an approval answer is about (item_175).
	TextHash string `json:"text_hash,omitempty"`
	OK       bool   `json:"ok"`
	Code     int    `json:"code"`
	Message  string `json:"message"`
	RunID    string `json:"run_id,omitempty"`
	// Tmux names the detached tmux session a Nest start runs in (item_188).
	Tmux string `json:"tmux,omitempty"`
	// Child is the children registry id of a started session (item_449): child_send takes it.
	Child string `json:"child,omitempty"`
}

// ActionLogName is the core action log, next to the missions root.
const ActionLogName = "actions.jsonl"

// NewSession is the body of POST /api/sessions.
type NewSession struct {
	Project string `json:"project"`
	Account string `json:"account,omitempty"`
	Prompt  string `json:"prompt,omitempty"`
	// EndState is what done looks like, kept on the session's children entry (item_449).
	EndState string `json:"end_state,omitempty"`
	// Parent is the chat that opens the session: butler or supervisor through the MCP tool, else nest.
	Parent string `json:"parent,omitempty"`
	// Scope (work, personal, hub) overrides the project's registry scope for the account pick (item_473).
	Scope string `json:"scope,omitempty"`
}

// launchScopes are the scopes a start may name for its account pick (crow --scope).
var launchScopes = map[string]bool{"work": true, "personal": true, "hub": true}

// scopeArgs is the crow --scope flag of a start, or an error for a scope crow does not know.
func scopeArgs(scope string) ([]string, error) {
	scope = strings.TrimSpace(scope)
	if scope == "" {
		return nil, nil
	}
	if !launchScopes[scope] {
		return nil, fmt.Errorf("scope %q: work, personal or hub", scope)
	}
	return []string{"--scope", scope}, nil
}

// sessionParents are the parents a start may name; anything else records nest.
var sessionParents = map[string]bool{"nest": true, "butler": true, "supervisor": true}

// Resume is the optional body of POST /api/sessions/{id}/resume. The cwd comes from the
// session row; Account overrides the row's account.
type Resume struct {
	Account string `json:"account,omitempty"`
}

// RunRequest is the body of POST /api/dispatch.
type RunRequest struct {
	Project string `json:"project"`
	Label   string `json:"label"`
	Prompt  string `json:"prompt"`
	Model   string `json:"model,omitempty"`
	// Account pins the run to one allowed account; empty lets crow-runs pick.
	Account string `json:"account,omitempty"`
	// Scope (work, personal, hub) overrides the project's registry scope for the account pick (item_473).
	Scope string `json:"scope,omitempty"`
}

// PromptAnswer is the body of POST /api/sessions/{pid}/answer (item_174): the prompt id the
// owner saw and the option tapped, allow (once) or deny. An AskUserQuestion prompt (item_193)
// takes answers instead: one entry per question, a list of 0-based option indexes or
// {"other": text, "options": [...]}; crow-prompt validates them against the questions.
type PromptAnswer struct {
	Prompt  string          `json:"prompt"`
	Option  string          `json:"option,omitempty"`
	Answers json.RawMessage `json:"answers,omitempty"`
	// Confirm is the exact prompt text the owner allowed: required to allow a work approval (item_462).
	Confirm string `json:"confirm,omitempty"`
}

// Send is the body of POST /api/sessions/{pid}/send. Files go to the session as attachments
// through the cdx channel (crow-focus --file); a session without remote control refuses them.
type Send struct {
	Text  string     `json:"text"`
	Files []SendFile `json:"files,omitempty"`
}

// SendFile is one attachment: a base name and its bytes (base64 in JSON).
type SendFile struct {
	Name string `json:"name"`
	Data []byte `json:"data"`
}

const (
	maxSendFiles = 8
	maxSendFile  = 20 << 20 // cdx refuses larger files
	maxSendBody  = 32 << 20
)

func (s *Server) routeLive(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/sessions", s.newSession)
	mux.HandleFunc("POST /api/sessions/{id}/resume", s.resume)
	mux.HandleFunc("GET /api/rescue/{account}", s.rescuePreview)
	mux.HandleFunc("POST /api/rescue/{account}", s.rescue)
	mux.HandleFunc("POST /api/sessions/{pid}/send", s.send)
	mux.HandleFunc("POST /api/sessions/{pid}/interrupt", s.agentCtl("interrupt"))
	mux.HandleFunc("POST /api/sessions/{pid}/stop", s.agentCtl("stop"))
	mux.HandleFunc("POST /api/sessions/{pid}/attach", s.agentCtl("attach"))
	mux.HandleFunc("POST /api/sessions/{pid}/answer", s.promptAnswer)
	mux.HandleFunc("POST /api/dispatch", s.dispatchRun)
	mux.HandleFunc("POST /api/dispatch/{run}/stop", s.stopRun)
	mux.HandleFunc("POST /api/dispatch/{run}/retry", s.retryRun)
	mux.HandleFunc("POST /api/dispatch/{run}/continue", s.continueRun)
	mux.HandleFunc("POST /api/dispatch/{run}/dismiss", s.dismissRun)
	mux.HandleFunc("POST /api/dispatch/{run}/push", s.pushRun)
	mux.HandleFunc("POST /api/dispatch/{run}/land", s.landRun)
	mux.HandleFunc("POST /api/today/{id}/done", s.mail("done"))
	mux.HandleFunc("POST /api/today/{id}/snooze", s.mail("snooze"))
	mux.HandleFunc("GET /api/today/{id}/thread", s.mailThread)
	mux.HandleFunc("POST /api/today/{id}/draft", s.mailDraft)
}

// errStale answers 409 when the section a target is checked against has no fresh data.
var errStale = errors.New("stale")

// live reads a section after refreshing it, so a target is checked against what is
// true now, not the last poll. A section that failed its refresh is stale.
func (s *Server) live(name string) (map[string]any, error) {
	e := s.ext[name]
	if e == nil {
		return nil, fmt.Errorf("%s: no such section: %w", name, errStale)
	}
	s.Refresh(name)
	return s.body(e)
}

// body is the section's last good object, errStale when the last run failed.
func (s *Server) body(e *ext) (map[string]any, error) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if !e.have || e.err != "" {
		return nil, e.stale()
	}
	m, _ := e.data.(map[string]any)
	if m == nil {
		return nil, fmt.Errorf("%s: not an object: %w", e.src.Name, errStale)
	}
	return m, nil
}

// staleError is what the owner reads while a section has no fresh data. The raw error is in the core log.
type staleError string

func (e staleError) Error() string { return string(e) }
func (staleError) Unwrap() error   { return errStale }

// stale says how old the section's data is, in plain words. The caller holds e.mu.
func (e *ext) stale() error {
	what := e.src.Name
	if what == "dispatch" {
		what = "runs"
	}
	if !e.have {
		return staleError("Updating, " + what + " not loaded yet. Try again in a moment.")
	}
	return staleError("Updating, " + what + " as of " + e.good.Local().Format("15:04") + ". Try again in a moment.")
}

// rows is the list under key of a section body.
func rows(m map[string]any, key string) []map[string]any {
	var out []map[string]any
	list, _ := m[key].([]any)
	for _, v := range list {
		if r, ok := v.(map[string]any); ok {
			out = append(out, r)
		}
	}
	return out
}

func str(r map[string]any, k string) string {
	switch v := r[k].(type) {
	case string:
		return v
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	}
	return ""
}

// liveFail writes the status of a check error: stale 409, the rest as given.
func liveFail(w http.ResponseWriter, err error, code int) {
	if errors.Is(err, errStale) {
		code = http.StatusConflict
	}
	fail(w, code, err.Error())
}

// agent finds a live claude process by pid in the dispatch section, in its last good view first.
func (s *Server) agent(pid string) (map[string]any, error) { return s.agentIn(s.cached, pid) }

// freshAgent is agent without data older than a failed refresh: what ends a process asks it.
func (s *Server) freshAgent(pid string) (map[string]any, error) { return s.agentIn(s.current, pid) }

func (s *Server) agentIn(view func(string) map[string]any, pid string) (map[string]any, error) {
	if n, err := strconv.Atoi(pid); err != nil || n <= 0 {
		return nil, fmt.Errorf("bad pid %q", pid)
	}
	// The cached view first: the scripts check the live state themselves (crow-prompt refuses
	// a stale prompt id), so a fresh 2 s crow-runs read only runs for a pid the cache lacks.
	if m := view("dispatch"); m != nil {
		if a := agentOf(m, pid); a != nil {
			return a, nil
		}
	}
	m, err := s.live("dispatch")
	if err != nil {
		return nil, err
	}
	if a := agentOf(m, pid); a != nil {
		return a, nil
	}
	return nil, fmt.Errorf("no live session with pid %s", pid)
}

func agentOf(m map[string]any, pid string) map[string]any {
	for _, a := range rows(m, "agents") {
		if str(a, "pid") == pid {
			return a
		}
	}
	return nil
}

// SessionName is what the live view calls a session: its project and its run label or title.
// Empty when the view does not list it.
func (s *Server) SessionName(session string) string {
	for _, a := range rows(s.cached("dispatch"), "agents") {
		if session == "" || str(a, "session_id") != session || str(a, "project") == "" {
			continue
		}
		title := str(a, "label")
		if title == "" {
			title = str(a, "title")
		}
		if title == "" {
			return str(a, "project")
		}
		return str(a, "project") + " (" + title + ")"
	}
	return ""
}

// current is cached, nil too when the last refresh failed.
func (s *Server) current(name string) map[string]any {
	if e := s.ext[name]; e != nil {
		e.mu.Lock()
		failed := e.err != ""
		e.mu.Unlock()
		if failed {
			return nil
		}
	}
	return s.cached(name)
}

// cached is the section's last good view without a refresh, however old, nil when it never loaded.
func (s *Server) cached(name string) map[string]any {
	e := s.ext[name]
	if e == nil {
		return nil
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	if !e.have {
		return nil
	}
	m, _ := e.data.(map[string]any)
	return m
}

// account checks an account the owner named: it must exist and not be "never".
func (s *Server) account(name string) error {
	if name == "" {
		return nil
	}
	m, err := s.live("accounts")
	if err != nil {
		return err
	}
	for _, a := range rows(m, "accounts") {
		if str(a, "name") == name {
			if str(a, "policy") == "never" {
				return fmt.Errorf("account %s is never used by crow", name)
			}
			return nil
		}
	}
	return fmt.Errorf("no account %q", name)
}

// project checks a registry project name.
func (s *Server) project(name string) error {
	if name == "" {
		return errors.New("project: required")
	}
	m, err := s.live("projects")
	if err != nil {
		return err
	}
	for _, p := range rows(m, "projects") {
		if str(p, "name") == name || str(p, "short") == name {
			return nil
		}
	}
	return fmt.Errorf("no project %q in the registry", name)
}

func (s *Server) send(w http.ResponseWriter, r *http.Request) {
	var b Send
	if !decodeN(w, r, &b, false, maxSendBody) {
		return
	}
	if strings.TrimSpace(b.Text) == "" {
		fail(w, http.StatusBadRequest, "text: required")
		return
	}
	if msg := checkFiles(b.Files); msg != "" {
		fail(w, http.StatusBadRequest, msg)
		return
	}
	pid := r.PathValue("pid")
	a, err := s.agent(pid)
	if err != nil {
		liveFail(w, err, http.StatusNotFound)
		return
	}
	args := []string{"--pid", pid, "--send", b.Text}
	if len(b.Files) > 0 {
		// cdx reads sources from /tmp only (or the session's tree) and keeps its own copy.
		dir, err := os.MkdirTemp("/tmp", "crow-send-")
		if err != nil {
			fail(w, http.StatusInternalServerError, "files: "+err.Error())
			return
		}
		defer os.RemoveAll(dir)
		for i, f := range b.Files {
			p := filepath.Join(dir, fmt.Sprintf("%d-%s", i, f.Name))
			if err := os.WriteFile(p, f.Data, 0o600); err != nil {
				fail(w, http.StatusInternalServerError, "files: "+err.Error())
				return
			}
			args = append(args, "--file", p)
		}
	}
	ev := LiveAction{Action: "send", Target: pid, Text: b.Text, Account: str(a, "account"), Project: str(a, "project")}
	s.runAction(w, ev, nil, "crow-focus", append(args, "--json")...)
	go s.Refresh("dispatch") // the reply does not wait: Nest polls the new state
}

// checkFiles returns why the attachments are refused, or "".
func checkFiles(files []SendFile) string {
	if len(files) > maxSendFiles {
		return fmt.Sprintf("files: at most %d", maxSendFiles)
	}
	for _, f := range files {
		if f.Name == "" || f.Name != filepath.Base(f.Name) || strings.HasPrefix(f.Name, ".") {
			return "files: name must be a plain file name"
		}
		if len(f.Data) == 0 || len(f.Data) > maxSendFile {
			return "files: " + f.Name + " is empty or over 20 MB"
		}
	}
	return ""
}

func (s *Server) agentCtl(action string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !decode(w, r, &struct{}{}, true) {
			return
		}
		pid := r.PathValue("pid")
		a, err := s.freshAgent(pid)
		if err != nil {
			liveFail(w, err, http.StatusNotFound)
			return
		}
		ev := LiveAction{Action: action, Target: pid, Account: str(a, "account"), Project: str(a, "project")}
		s.runAction(w, ev, nil, "crow-focus", "--pid", pid, "--"+action, "--json")
		go s.Refresh("dispatch") // the reply does not wait: Nest polls the new state
	}
}

// promptAnswer presses allow or deny on the permission prompt a session waits on. The prompt
// must still be the one the owner saw (409 otherwise, nothing pressed); allow on a work
// push or MR needs confirm equal to the exact prompt text, checked here and again by the
// script (owner prefs: approvals on the exact text, item_462). That allow is refused over the
// unix socket, where any local process may call, and on a text too long to keep whole.
func (s *Server) promptAnswer(w http.ResponseWriter, r *http.Request) {
	var b PromptAnswer
	if !decode(w, r, &b, false) {
		return
	}
	asks := len(b.Answers) > 0 && string(b.Answers) != "null"
	if asks == (b.Option != "") || (!asks && b.Option != "allow" && b.Option != "deny") {
		fail(w, http.StatusBadRequest, "option: allow or deny, or answers")
		return
	}
	if asks && (b.Answers[0] != '[' || !json.Valid(b.Answers)) {
		fail(w, http.StatusBadRequest, "answers: one entry per question")
		return
	}
	if strings.TrimSpace(b.Prompt) == "" {
		fail(w, http.StatusBadRequest, "prompt: required")
		return
	}
	pid := r.PathValue("pid")
	a, err := s.agent(pid)
	if err != nil {
		liveFail(w, err, http.StatusNotFound)
		return
	}
	p, _ := a["prompt"].(map[string]any)
	switch {
	case p == nil || str(p, "id") != b.Prompt:
		fail(w, http.StatusConflict, "pid "+pid+" no longer waits on that prompt")
		return
	case b.Option == "allow" && str(p, "work_approval") != "" && onUnix(r):
		fail(w, http.StatusForbidden, "work approval on "+str(p, "work_approval")+": the owner allows it from Nest")
		return
	case b.Option == "allow" && str(p, "work_approval") != "" && (b.Confirm != str(p, "detail") || p["truncated"] == true):
		fail(w, http.StatusConflict, "work approval on "+str(p, "work_approval")+": allow it on the exact text it shows")
		return
	case asks && p["questions"] == nil:
		fail(w, http.StatusConflict, "pid "+pid+": that prompt takes allow or deny")
		return
	case b.Option == "allow" && p["questions"] != nil:
		fail(w, http.StatusConflict, "pid "+pid+": that prompt takes answers")
		return
	}
	verb, args := b.Option, []string{"--option", b.Option}
	if b.Option == "allow" && str(p, "work_approval") != "" {
		args = append(args, "--confirm", b.Confirm)
	}
	if asks {
		var compact bytes.Buffer
		_ = json.Compact(&compact, b.Answers)
		verb, args = "answers", []string{"--answers", compact.String()}
	}
	ev := LiveAction{Action: "answer", Target: pid, Text: verb + ": " + str(p, "tool") + " " + str(p, "detail"),
		Account: str(a, "account"), Project: str(a, "project")}
	s.runAction(w, ev, nil, "crow-prompt", append(append([]string{"answer", "--pid", pid, "--prompt", b.Prompt}, args...), "--json")...)
	go s.Refresh("dispatch") // the reply does not wait: Nest polls the new state
}

func (s *Server) resume(w http.ResponseWriter, r *http.Request) {
	var b Resume
	if !decode(w, r, &b, true) {
		return
	}
	id := r.PathValue("id")
	m, err := s.live("sessions")
	if err != nil {
		liveFail(w, err, http.StatusNotFound)
		return
	}
	var row map[string]any
	for _, x := range rows(m, "sessions") {
		if str(x, "conversation_id") == id {
			row = x
		}
	}
	if row == nil {
		fail(w, http.StatusNotFound, fmt.Sprintf("no session %q", id))
		return
	}
	acct := b.Account
	if acct == "" {
		acct = str(row, "account")
	}
	if err := s.account(acct); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	ev := LiveAction{Action: "resume", Target: id, Account: acct, Project: str(row, "project")}
	// Headless like a new session (item_240): no desktop window, the reply names the tmux session.
	s.runAction(w, ev, []string{"CROW_TERMINAL=headless"}, "crow-focus", "--pid", "0", "--account", acct, "--cwd", str(row, "cwd"), "--session", id)
	go s.Refresh("dispatch") // the reply does not wait: Nest polls the new state
	s.Refresh("sessions")
}

// newSession opens a new window like the deck's terminal action: crow term picks a free
// allowed account unless the owner named one.
func (s *Server) newSession(w http.ResponseWriter, r *http.Request) {
	var b NewSession
	if !decode(w, r, &b, false) {
		return
	}
	if err := s.project(b.Project); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	if err := s.account(b.Account); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	scope, err := scopeArgs(b.Scope)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	// Headless: the session runs in a detached tmux session, no desktop window (item_188).
	// Send, answer and stop reach it through its tmux pane; attach opens a terminal on it.
	env := []string{"CROW_TERMINAL=headless"}
	if b.Account != "" {
		env = append(env, "CROW_ACCOUNT="+b.Account)
	}
	// The session joins the children registry (item_449) so child_send reaches it and the
	// supervisor watches it: crow term registers it once the account is picked.
	parent := strings.TrimSpace(b.Parent)
	if !sessionParents[parent] {
		parent = "nest"
	}
	env = append(env, "CROW_CHILD_PARENT="+parent)
	if e := strings.TrimSpace(b.EndState); e != "" {
		env = append(env, "CROW_CHILD_END="+e)
	}
	// A live session on an account never blocks a launch: auto picks the account with the
	// most room, busy or not, and never asks. Only quota and policy refuse.
	args := append(append([]string{"term", "--on-busy", "allow"}, scope...), b.Project)
	if b.Prompt != "" {
		args = append(args, b.Prompt)
	}
	ev := LiveAction{Action: "start", Target: b.Project, Text: b.Prompt, Account: b.Account, Project: b.Project}
	s.runAction(w, ev, env, "crow", args...)
	go s.Refresh("dispatch") // the reply does not wait: Nest polls the new state
}

func (s *Server) dispatchRun(w http.ResponseWriter, r *http.Request) {
	var b RunRequest
	if !decode(w, r, &b, false) {
		return
	}
	if strings.TrimSpace(b.Label) == "" || strings.TrimSpace(b.Prompt) == "" {
		fail(w, http.StatusBadRequest, "label and prompt: required")
		return
	}
	if err := s.project(b.Project); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	if err := s.account(b.Account); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	scope, err := scopeArgs(b.Scope)
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	m, err := s.live("dispatch")
	if err != nil {
		liveFail(w, err, http.StatusConflict)
		return
	}
	if slots, _ := m["slots"].(map[string]any); slots != nil {
		busy, _ := slots["busy"].(float64)
		max, _ := slots["max"].(float64)
		if max > 0 && busy >= max {
			fail(w, http.StatusConflict, fmt.Sprintf("%d runs already running (max %d)", int(busy), int(max)))
			return
		}
	}
	f, err := os.CreateTemp("", "crow-nest-prompt-*.md")
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer os.Remove(f.Name())
	_, err = f.WriteString(b.Prompt)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	args := []string{"dispatch", b.Project, b.Label, "--prompt-file", f.Name(), "--json"}
	if b.Model != "" {
		args = append(args, "--model", b.Model)
	}
	if b.Account != "" {
		args = append(args, "--account", b.Account)
	}
	args = append(args, scope...)
	ev := LiveAction{Action: "dispatch", Target: b.Project, Text: b.Prompt, Account: b.Account, Project: b.Project}
	s.runAction(w, ev, nil, "crow-runs", args...)
	go s.Refresh("dispatch") // the reply does not wait: Nest polls the new state
}

func (s *Server) stopRun(w http.ResponseWriter, r *http.Request) {
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	run := r.PathValue("run")
	m, err := s.live("dispatch")
	if err != nil {
		liveFail(w, err, http.StatusNotFound)
		return
	}
	var row map[string]any
	for _, a := range rows(m, "agents") {
		if run != "" && str(a, "run_id") == run {
			row = a
		}
	}
	if row == nil {
		fail(w, http.StatusNotFound, fmt.Sprintf("no live run %q", run))
		return
	}
	ev := LiveAction{Action: "run_stop", Target: run, Account: str(row, "account"), Project: str(row, "project")}
	s.runAction(w, ev, nil, "crow-runs", "stop", run, "--json")
	go s.Refresh("dispatch") // the reply does not wait: Nest polls the new state
}

// retryRun starts a finished run again on its prompt, account and worktree (crow-runs retry).
// Account, when set, starts it on that account instead of the run's own. The owner asked: it counts as manual.
func (s *Server) retryRun(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Account string `json:"account,omitempty"`
	}
	if !decode(w, r, &b, true) {
		return
	}
	if err := s.account(b.Account); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	run := r.PathValue("run")
	row, ok := s.restartable(w, run)
	if !ok {
		return
	}
	ev := LiveAction{Action: "run_retry", Target: run, Account: str(row, "account"), Project: str(row, "project")}
	args := []string{"retry", run, "--json", "--by", "manual"}
	if b.Account != "" {
		ev.Account = b.Account
		args = append(args, "--account", b.Account)
	}
	s.runAction(w, ev, nil, "crow-runs", args...)
	go s.Refresh("dispatch") // the reply does not wait: Nest polls the new state
}

// continueRun continues a run its budget cut on a raised budget (crow-runs continue, item_486).
func (s *Server) continueRun(w http.ResponseWriter, r *http.Request) {
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	run := r.PathValue("run")
	row, ok := s.restartable(w, run)
	if !ok {
		return
	}
	if st := str(row, "status"); st != "budget" {
		fail(w, http.StatusConflict, fmt.Sprintf("run %q ended %s; only a run cut by its budget continues", run, st))
		return
	}
	ev := LiveAction{Action: "run_continue", Target: run, Account: str(row, "account"), Project: str(row, "project")}
	s.runAction(w, ev, nil, "crow-runs", "continue", run, "--json", "--by", "manual")
	go s.Refresh("dispatch") // the reply does not wait: Nest polls the new state
}

// restartable is the finished row of run when a run slot is free; else it answers the refusal.
func (s *Server) restartable(w http.ResponseWriter, run string) (map[string]any, bool) {
	m, err := s.live("dispatch")
	if err != nil {
		liveFail(w, err, http.StatusNotFound)
		return nil, false
	}
	var row map[string]any
	for _, a := range rows(m, "finished") {
		if run != "" && str(a, "run_id") == run {
			row = a
		}
	}
	if row == nil {
		fail(w, http.StatusNotFound, fmt.Sprintf("no finished run %q", run))
		return nil, false
	}
	if slots, _ := m["slots"].(map[string]any); slots != nil {
		busy, _ := slots["busy"].(float64)
		max, _ := slots["max"].(float64)
		if max > 0 && busy >= max {
			fail(w, http.StatusConflict, fmt.Sprintf("%d runs already running (max %d)", int(busy), int(max)))
			return nil, false
		}
	}
	return row, true
}

// dismissRun marks a finished run dismissed (crow-runs dismiss): it leaves needs and stays in history.
func (s *Server) dismissRun(w http.ResponseWriter, r *http.Request) {
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	run := r.PathValue("run")
	m, err := s.live("dispatch")
	if err != nil {
		liveFail(w, err, http.StatusNotFound)
		return
	}
	var row map[string]any
	for _, a := range rows(m, "finished") {
		if run != "" && str(a, "run_id") == run {
			row = a
		}
	}
	if row == nil {
		fail(w, http.StatusNotFound, fmt.Sprintf("no finished run %q", run))
		return
	}
	ev := LiveAction{Action: "run_dismiss", Target: run, Account: str(row, "account"), Project: str(row, "project")}
	s.runAction(w, ev, nil, "crow-runs", "dismiss", run, "--json")
	go s.Refresh("dispatch") // the reply does not wait: Nest polls the new state
}

// gitPush runs `git push <remote> <branch>` in dir; tests swap it.
var gitPush = func(dir, remote, branch string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", "push", remote, branch)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0")
	return cmd.CombinedOutput()
}

// runItem finds a run in the work feed: its own item, or its mission's attempt (item_494)
// read as one. Nil when the feed does not list it.
func runItem(items []contract.WorkItem, run string) *contract.WorkItem {
	if run == "" {
		return nil
	}
	for i := range items {
		if items[i].Kind == contract.WorkRun && items[i].Source.Ref == run {
			return &items[i]
		}
		for _, a := range items[i].Attempts {
			if items[i].Kind == contract.WorkMission && a.Run == run && a.State != "" {
				return &contract.WorkItem{ID: contract.WorkRun + ":" + run, Kind: contract.WorkRun, Project: a.Project,
					State: a.State, Title: a.Title, Why: a.Why, Mission: items[i].Mission, Push: a.Push,
					Source: contract.WorkSource{Section: "dispatch", Ref: run}}
			}
		}
	}
	return nil
}

// pushRun pushes a finished run's branch to its remote on the owner's tap (item_391): the
// work feed's push block names remote and branch, and a refused push (main of a work repo)
// never runs.
func (s *Server) pushRun(w http.ResponseWriter, r *http.Request) {
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	run := r.PathValue("run")
	sec, err := s.work()
	if err != nil {
		liveFail(w, err, http.StatusNotFound)
		return
	}
	items, _ := sec.Data.([]contract.WorkItem)
	it := runItem(items, run)
	switch {
	case it == nil:
		fail(w, http.StatusNotFound, fmt.Sprintf("no finished run %q", run))
		return
	case it.Push == nil:
		fail(w, http.StatusConflict, fmt.Sprintf("run %s has nothing to push", run))
		return
	case !it.Push.Allowed:
		fail(w, http.StatusForbidden, it.Why)
		return
	}
	var cwd, account string
	if m, err := s.live("dispatch"); err == nil {
		for _, a := range rows(m, "finished") {
			if str(a, "run_id") == run {
				cwd, account = str(a, "cwd"), str(a, "account")
			}
		}
	}
	if cwd == "" {
		fail(w, http.StatusConflict, fmt.Sprintf("run %s has no worktree to push from", run))
		return
	}
	ev := LiveAction{Action: "run_push", Target: run, Account: account, Project: it.Project,
		TS: s.o.Now().UTC().Format(time.RFC3339), Actor: "owner", Surface: Surface}
	out, perr := gitPush(cwd, it.Push.Remote, it.Push.Branch)
	code := http.StatusOK
	if perr != nil {
		ev.Code, code = 2, http.StatusBadGateway
		ev.Message = "git push failed: " + perr.Error()
		if l := strings.TrimSpace(string(lastLineOf(out))); l != "" {
			ev.Message = "git push failed: " + l
		}
	} else {
		ev.OK = true
		ev.Message = fmt.Sprintf("pushed %s to %s", it.Push.Branch, it.Push.Remote)
	}
	if lerr := s.logAction(ev); lerr != nil {
		fail(w, http.StatusInternalServerError, "push ran but was not logged: "+lerr.Error())
		return
	}
	go s.Refresh("dispatch") // the next read files the run done
	writeJSON(w, code, ev)
}

// todayMail checks the mail id is listed in Today (important or flagged) and writes the
// error reply when it is not.
func (s *Server) todayMail(w http.ResponseWriter, id string) bool {
	m, err := s.live("today")
	if err != nil {
		liveFail(w, err, http.StatusNotFound)
		return false
	}
	for _, key := range []string{"important", "flagged"} {
		for _, x := range rows(m, key) {
			if str(x, "id") == id {
				return true
			}
		}
	}
	fail(w, http.StatusNotFound, fmt.Sprintf("no mail %q in Today", id))
	return false
}

func (s *Server) mail(action string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !decode(w, r, &struct{}{}, true) {
			return
		}
		id := r.PathValue("id")
		if !s.todayMail(w, id) {
			return
		}
		s.runAction(w, LiveAction{Action: action, Target: id}, nil, "crow-today", action, id, "--json")
		s.Refresh("today")
	}
}

// mailThread is GET /api/today/{id}/thread: the mail's thread from crow-today, newest first.
func (s *Server) mailThread(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !s.todayMail(w, id) {
		return
	}
	if s.o.Script == nil {
		fail(w, http.StatusServiceUnavailable, "no script runner (CROW_ENGINE unset)")
		return
	}
	out, err := s.o.Script(nil, "crow-today", "thread", id, "--json")
	var t struct {
		OK       bool             `json:"ok"`
		Error    string           `json:"error"`
		Subject  string           `json:"subject"`
		Messages []map[string]any `json:"messages"`
	}
	if jerr := json.Unmarshal(lastLineOf(out), &t); jerr != nil || !t.OK {
		msg := "crow-today thread: no reply"
		switch {
		case t.Error != "":
			msg = t.Error
		case err != nil:
			msg = err.Error()
		}
		fail(w, http.StatusBadGateway, msg)
		return
	}
	if t.Messages == nil {
		t.Messages = []map[string]any{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"subject": t.Subject, "messages": t.Messages})
}

// MailDraft is the body of POST /api/today/{id}/draft.
type MailDraft struct {
	Text string `json:"text"`
	All  bool   `json:"all"`
}

// mailDraft is POST /api/today/{id}/draft: saves the reply as an Outlook draft through
// crow-today (crow-mail-draft checks run). Nothing is sent.
func (s *Server) mailDraft(w http.ResponseWriter, r *http.Request) {
	var b MailDraft
	if !decode(w, r, &b, false) {
		return
	}
	if strings.TrimSpace(b.Text) == "" {
		fail(w, http.StatusBadRequest, "text: the reply is empty")
		return
	}
	id := r.PathValue("id")
	if !s.todayMail(w, id) {
		return
	}
	f, err := os.CreateTemp(s.o.StateDir, "mail-draft-*.txt")
	if err == nil {
		_, err = f.WriteString(b.Text)
		if cerr := f.Close(); err == nil {
			err = cerr
		}
	}
	if f != nil {
		defer os.Remove(f.Name())
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, "draft text not written: "+err.Error())
		return
	}
	args := []string{"draft", id, "--file", f.Name(), "--json"}
	if b.All {
		args = append(args, "--all")
	}
	s.runAction(w, LiveAction{Action: "draft", Target: id}, nil, "crow-today", args...)
	s.Refresh("today")
}

// result is the action result line of a --json script (script action.schema.json) or
// the crow-runs dispatch reply.
type result struct {
	OK      bool   `json:"ok"`
	Code    *int   `json:"code"`
	Message string `json:"message"`
	RunID   string `json:"run_id"`
	Account string `json:"account"`
	Tmux    string `json:"tmux"`
	Child   string `json:"child"`
	Error   *struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

// runAction runs one script, logs the action and writes the reply: 200 done, 409 when
// the script refused (code 1, a full or busy dispatch), 502 when it failed.
func (s *Server) runAction(w http.ResponseWriter, ev LiveAction, env []string, name string, args ...string) {
	ev.TS, ev.Actor, ev.Surface = s.o.Now().UTC().Format(time.RFC3339), "owner", Surface
	if s.o.Script == nil {
		fail(w, http.StatusServiceUnavailable, "no script runner (CROW_ENGINE unset)")
		return
	}
	out, err := s.o.Script(env, name, args...)
	var res result
	parsed := json.Unmarshal(tailLine(out), &res) == nil && (res.Code != nil || res.Error != nil || res.OK)
	switch {
	case parsed && res.OK:
		ev.OK, ev.Code, ev.Message = true, 0, res.Message
		ev.RunID, ev.Tmux, ev.Child = res.RunID, res.Tmux, res.Child
		if ev.Account == "" {
			ev.Account = res.Account
		}
		if ev.Message == "" && res.RunID != "" {
			ev.Message = "dispatched run " + res.RunID
		}
	case parsed && res.Error != nil:
		ev.Message = res.Error.Code + ": " + res.Error.Message
		ev.Code = 1
		if res.Error.Code != "too_many_runs" && res.Error.Code != "cwd_busy" {
			ev.Code = 2
		}
	case parsed:
		ev.Code, ev.Message = 2, res.Message
		if *res.Code == 1 {
			ev.Code = 1
		}
	case err == nil:
		ev.OK, ev.Message = true, strings.TrimSpace(string(tailLine(out)))
		if ev.Message == "" && ev.Action == "start" {
			ev.Message = "opened a window on " + ev.Project
		} else if ev.Message == "" {
			ev.Message = ev.Action + " " + ev.Target
		}
	default:
		ev.Code, ev.Message = 2, err.Error()
	}
	if lerr := s.logAction(ev); lerr != nil {
		fail(w, http.StatusInternalServerError, "action ran but was not logged: "+lerr.Error())
		return
	}
	code := http.StatusOK
	switch ev.Code {
	case 1:
		code = http.StatusConflict
	case 2:
		code = http.StatusBadGateway
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(ev)
}

var logMu sync.Mutex

// logAction appends ev to the action log. Lines are never rewritten.
func (s *Server) logAction(ev LiveAction) error {
	return LogAction(s.o.ActionLog, ev)
}

// LogAction appends ev to the action log at p (the butler's owner orders use it, item_421).
func LogAction(p string, ev LiveAction) error {
	if p == "" {
		return errors.New("no action log path")
	}
	line, err := json.Marshal(ev)
	if err != nil {
		return err
	}
	logMu.Lock()
	defer logMu.Unlock()
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	f, err := os.OpenFile(p, os.O_WRONLY|os.O_APPEND|os.O_CREATE, 0o600)
	if err != nil {
		return err
	}
	if _, err := f.Write(append(line, '\n')); err != nil {
		f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

// tailLine is the last non-empty line of b.
func tailLine(b []byte) []byte {
	b = bytes.TrimSpace(b)
	if i := bytes.LastIndexByte(b, '\n'); i >= 0 {
		return b[i+1:]
	}
	return b
}
