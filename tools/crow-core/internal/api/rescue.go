package api

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
)

// RescueScript moves the sessions a usage limit cut to another account (item_366).
const RescueScript = "crow-relaunch"

// RescuePreview is GET /api/rescue/{account}[?to=T]: what a rescue would move, and where.
type RescuePreview struct {
	Source   string          `json:"source"`
	Target   string          `json:"target"`
	Sessions []RescueSession `json:"sessions"`
	Left     []RescueLeft    `json:"left"`
}

// RescueSession is one session a rescue moves. Open: still running, closed once its copy is up.
type RescueSession struct {
	ID     string `json:"id"`
	Cwd    string `json:"cwd"`
	Why    string `json:"why"`
	Prompt string `json:"prompt"`
	Open   bool   `json:"open"`
}

// RescueLeft is one session a rescue leaves alone, with the reason.
type RescueLeft struct {
	ID  string `json:"id"`
	Why string `json:"why"`
}

// Rescue is the body of POST /api/rescue/{account}: the account and the sessions the owner
// saw in the preview. Nothing else moves.
type Rescue struct {
	To       string   `json:"to"`
	Sessions []string `json:"sessions"`
}

var reSession = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]*$`)

// rescueAccounts checks both accounts; false when it already replied.
func (s *Server) rescueAccounts(w http.ResponseWriter, names ...string) bool {
	for _, n := range names {
		if err := s.account(n); err != nil {
			liveFail(w, err, http.StatusBadRequest)
			return false
		}
	}
	return true
}

func (s *Server) rescuePreview(w http.ResponseWriter, r *http.Request) {
	from, to := r.PathValue("account"), r.URL.Query().Get("to")
	if !s.rescueAccounts(w, from, to) {
		return
	}
	if s.o.Script == nil {
		fail(w, http.StatusServiceUnavailable, "no script runner (CROW_ENGINE unset)")
		return
	}
	args := []string{"rescue", from, "--dry-run", "--json"}
	if to != "" {
		args = append(args, "--to", to)
	}
	out, err := s.o.Script(nil, RescueScript, args...)
	if err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	var p RescuePreview
	if json.Unmarshal(tailLine(out), &p) != nil || p.Target == "" {
		fail(w, http.StatusBadGateway, RescueScript+" rescue: no JSON reply")
		return
	}
	if p.Sessions == nil {
		p.Sessions = []RescueSession{}
	}
	if p.Left == nil {
		p.Left = []RescueLeft{}
	}
	writeJSON(w, http.StatusOK, p)
}

// rescue moves the sessions headless, like a resume. The owner picked them in Nest: --picked.
func (s *Server) rescue(w http.ResponseWriter, r *http.Request) {
	var b Rescue
	if !decode(w, r, &b, false) {
		return
	}
	from := r.PathValue("account")
	if b.To == "" || len(b.Sessions) == 0 {
		fail(w, http.StatusBadRequest, "to and sessions: required")
		return
	}
	for _, id := range b.Sessions {
		if !reSession.MatchString(id) {
			fail(w, http.StatusBadRequest, "bad session id")
			return
		}
	}
	if !s.rescueAccounts(w, from, b.To) {
		return
	}
	s.runAction(w, LiveAction{Action: "rescue", Target: from, Account: b.To}, []string{"CROW_TERMINAL=headless"},
		RescueScript, "rescue", from, "--to", b.To, "--only", strings.Join(b.Sessions, ","), "--picked", "--json")
	go s.Refresh("dispatch") // the reply does not wait: Nest polls the new state
	s.Refresh("sessions")
}
