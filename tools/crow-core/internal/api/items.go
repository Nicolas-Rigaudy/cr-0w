package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
)

// ItemScript builds the session prompt for a backlog item and starts it (item_330).
const ItemScript = "crow-start-item"

// itemRef is a backlog ref or its id: item_330 or item_330_start_a_session.
var itemRef = regexp.MustCompile(`^item_[0-9]+(_[a-z0-9_]+)?$`)

// StartItem is the optional body of POST /api/items/{project}/{ref}/start.
type StartItem struct {
	Account string `json:"account,omitempty"`
}

func (s *Server) routeItems(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/items/{project}/{ref}/prompt", s.itemPrompt)
	mux.HandleFunc("POST /api/items/{project}/{ref}/start", s.startItem)
}

// itemTarget checks the project against the registry and the ref's shape.
func (s *Server) itemTarget(w http.ResponseWriter, r *http.Request) (string, string, bool) {
	project, ref := r.PathValue("project"), r.PathValue("ref")
	if err := s.project(project); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return "", "", false
	}
	if !itemRef.MatchString(ref) {
		liveFail(w, errors.New(ref+": not a backlog item ref"), http.StatusBadRequest)
		return "", "", false
	}
	return project, ref, true
}

// itemPrompt answers the exact prompt a start would send, for the confirm sheet.
// 409 when the script refuses (no such item), with its reason.
func (s *Server) itemPrompt(w http.ResponseWriter, r *http.Request) {
	project, ref, ok := s.itemTarget(w, r)
	if !ok {
		return
	}
	if s.o.Script == nil {
		fail(w, http.StatusServiceUnavailable, "no script runner (CROW_ENGINE unset)")
		return
	}
	out, err := s.o.Script(nil, ItemScript, "prompt", project, ref)
	var res struct {
		Prompt  string `json:"prompt"`
		Message string `json:"message"`
	}
	line := tailLine(out)
	switch {
	case json.Unmarshal(line, &res) == nil && res.Prompt != "" && err == nil:
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(line)
	case res.Message != "":
		fail(w, scriptStatus(err), res.Message)
	case err != nil:
		fail(w, scriptStatus(err), err.Error())
	default:
		fail(w, http.StatusBadGateway, ItemScript+" prompt: no JSON reply")
	}
}

// startItem starts a session on the item's prompt like New session does: dispatch policy
// picks the account unless the owner named one. The script marks the item In progress.
func (s *Server) startItem(w http.ResponseWriter, r *http.Request) {
	project, ref, ok := s.itemTarget(w, r)
	if !ok {
		return
	}
	var b StartItem
	if !decode(w, r, &b, true) {
		return
	}
	if err := s.account(b.Account); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	env := []string{"CROW_TERMINAL=headless"}
	busy := "fail"
	if b.Account != "" {
		env = append(env, "CROW_ACCOUNT="+b.Account)
		busy = "allow"
	}
	ev := LiveAction{Action: "start", Target: project + " " + ref, Account: b.Account, Project: project}
	s.runAction(w, ev, env, ItemScript, "start", project, ref, "--on-busy", busy)
	s.Refresh("dispatch")
}
