package api

// Conversation pages of a live session, a dispatch run or a mission's last run
// (item_148 read path, item_177 chat, item_318 run by id). Each read runs `crow-runs conversation`, which
// asks cdx by the exact conversation id. Paging follows cdx: tail (default 50), cursor
// for what came after, before for older turns.

import (
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"

	"crow-core/internal/mission"
)

func (s *Server) routeConversation(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/sessions/{pid}/conversation", s.sessionConversation)
	mux.HandleFunc("GET /api/missions/{id}/conversation", s.missionConversation)
	mux.HandleFunc("GET /api/runs/{id}/conversation", s.runConversation)
}

// runID is a run id or prefix as crow-runs prints it: letters, digits, dash, underscore.
var runID = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`)

// runConversation is the transcript of one dispatch run by its id, live or ended
// (item_318). Nest reads it while the run works and once more after it ends.
func (s *Server) runConversation(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !runID.MatchString(id) {
		fail(w, http.StatusBadRequest, "bad run id")
		return
	}
	s.conversation(w, r, "--run", id)
}

// Conversation is the reply: the cdx page plus where it was read from.
type Conversation struct {
	Account        string           `json:"account"`
	ConversationID string           `json:"conversation_id"`
	Entries        []map[string]any `json:"entries"`
	NextCursor     string           `json:"next_cursor,omitempty"`
	BeforeCursor   string           `json:"before_cursor,omitempty"`
	HasMore        bool             `json:"has_more"`
	ResetRequired  bool             `json:"reset_required,omitempty"`
}

func (s *Server) sessionConversation(w http.ResponseWriter, r *http.Request) {
	pid := r.PathValue("pid")
	known := agentOf(s.cached("dispatch"), pid)
	if s.o.SessionFile != nil && str(known, "run_id") == "" {
		if acct, id, ok := s.o.SessionFile(pid); ok {
			s.conversation(w, r, "--account", acct, "--conversation", id)
			return
		}
	}
	a, err := s.agent(pid)
	if err != nil {
		liveFail(w, err, http.StatusNotFound)
		return
	}
	if run := str(a, "run_id"); run != "" {
		s.conversation(w, r, "--run", run)
		return
	}
	acct, id := str(a, "account"), str(a, "session_id")
	if acct == "" || id == "" {
		fail(w, http.StatusConflict, "session has no conversation id yet")
		return
	}
	s.conversation(w, r, "--account", acct, "--conversation", id)
}

func (s *Server) missionConversation(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	d, err := s.o.Env.Detail(r.PathValue("id"))
	s.mu.Unlock()
	if errors.Is(err, mission.ErrNotFound) {
		fail(w, http.StatusNotFound, "no mission")
		return
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	if len(d.Runs) > 0 {
		s.conversation(w, r, "--run", d.Runs[len(d.Runs)-1].Run)
		return
	}
	// A linked mission worked in a handoff session or a dispatch run (item_459).
	if target := s.missionWork(d.Mission.ID); target != nil {
		s.conversation(w, r, target...)
		return
	}
	// A mission that did its work itself: its versions are its conversation.
	if c, ok := ownConversation(d); ok {
		writeJSON(w, http.StatusOK, c)
		return
	}
	fail(w, http.StatusConflict, "mission has no work yet")
}

// convRef is the conversation of a session: the account and the conversation id.
type convRef struct{ account, id string }

// missionSessions remembers the last session seen for each mission, so a closed handoff
// session still opens after it left the dispatch scan. Memory only: a core restart forgets it.
type missionSessions struct {
	mu sync.Mutex
	m  map[string]convRef
}

// note records the live sessions of a dispatch read that name their mission.
func (ms *missionSessions) note(dispatch map[string]any) {
	ms.mu.Lock()
	defer ms.mu.Unlock()
	for _, a := range rows(dispatch, "agents") {
		if str(a, "kind") == "session" && str(a, "mission") != "" && str(a, "account") != "" && str(a, "session_id") != "" {
			if ms.m == nil {
				ms.m = map[string]convRef{}
			}
			ms.m[str(a, "mission")] = convRef{str(a, "account"), str(a, "session_id")}
		}
	}
}

func (ms *missionSessions) get(id string) (convRef, bool) {
	ms.mu.Lock()
	defer ms.mu.Unlock()
	c, ok := ms.m[id]
	return c, ok
}

// missionWork is the conversation target of a mission's linked work, newest first: a live
// session or run, a finished run, a session parked on a usage limit, a session seen earlier.
func (s *Server) missionWork(id string) []string {
	if m := s.cached("dispatch"); m != nil {
		s.linked.note(m)
		for _, a := range rows(m, "agents") {
			if str(a, "mission") != id {
				continue
			}
			if run := str(a, "run_id"); run != "" {
				return []string{"--run", run}
			}
			if str(a, "account") != "" && str(a, "session_id") != "" {
				return []string{"--account", str(a, "account"), "--conversation", str(a, "session_id")}
			}
		}
		run, ended := "", ""
		for _, f := range rows(m, "finished") {
			if str(f, "mission") == id && str(f, "run_id") != "" && (run == "" || str(f, "ended_at") > ended) {
				run, ended = str(f, "run_id"), str(f, "ended_at")
			}
		}
		if run != "" {
			return []string{"--run", run}
		}
	}
	if m := s.cached("sessions"); m != nil {
		var best map[string]any
		for _, r := range rows(m, "sessions") {
			if str(r, "mission") == id && str(r, "account") != "" && str(r, "conversation_id") != "" &&
				(best == nil || str(r, "last_event") > str(best, "last_event")) {
				best = r
			}
		}
		if best != nil {
			return []string{"--account", str(best, "account"), "--conversation", str(best, "conversation_id")}
		}
	}
	if c, ok := s.linked.get(id); ok {
		return []string{"--account", c.account, "--conversation", c.id}
	}
	return nil
}

// ownConversation turns a mission's versions into chat entries: each version's summary and
// questions as the mission's turn, the owner's answers as the reply. False when it has none.
func ownConversation(d mission.MissionDetail) (Conversation, bool) {
	c := Conversation{ConversationID: "mission:" + d.Mission.ID, Entries: []map[string]any{}}
	at := d.Mission.Updated
	add := func(id, role, text string) {
		if strings.TrimSpace(text) != "" {
			c.Entries = append(c.Entries, map[string]any{"at": at, "id": id, "role": role, "text": text})
		}
	}
	for _, v := range d.Versions {
		n := strconv.Itoa(v.Version)
		text := v.Summary
		for _, q := range v.Questions {
			text = strings.TrimSpace(text + "\n\n- " + q.Text)
		}
		add("v"+n, "assistant", text)
		for i, a := range v.Answers {
			add("v"+n+"-a"+strconv.Itoa(i+1), "user", a)
		}
	}
	return c, len(c.Entries) > 0
}

// conversation runs the script with the target args and the page asked in the query.
func (s *Server) conversation(w http.ResponseWriter, r *http.Request, target ...string) {
	if s.o.Script == nil {
		fail(w, http.StatusServiceUnavailable, "no script runner (CROW_ENGINE unset)")
		return
	}
	q := r.URL.Query()
	args := append([]string{"conversation"}, target...)
	switch {
	case q.Get("cursor") != "":
		args = append(args, "--cursor", q.Get("cursor"))
	case q.Get("before") != "":
		args = append(args, "--before", q.Get("before"))
	case q.Get("tail") != "":
		n, err := strconv.Atoi(q.Get("tail"))
		if err != nil || n < 1 || n > 200 {
			fail(w, http.StatusBadRequest, "tail: 1 to 200")
			return
		}
		args = append(args, "--tail", strconv.Itoa(n))
	}
	out, err := s.o.Script(nil, "crow-runs", append(args, "--json")...)
	var page struct {
		OK    bool `json:"ok"`
		Error *struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
		Reason        *string          `json:"reason"`
		Account       string           `json:"account"`
		ID            string           `json:"conversation_id"`
		Entries       []map[string]any `json:"entries"`
		Next          *string          `json:"next_cursor"`
		Before        *string          `json:"before_cursor"`
		HasMore       bool             `json:"has_more"`
		ResetRequired bool             `json:"reset_required"`
	}
	if jerr := json.Unmarshal(lastLineOf(out), &page); jerr != nil {
		msg := "crow-runs conversation: no reply"
		if err != nil {
			msg = err.Error()
		}
		fail(w, http.StatusBadGateway, msg)
		return
	}
	if !page.OK {
		msg := "conversation not readable"
		switch {
		case page.Error != nil:
			msg = page.Error.Message
		case page.Reason != nil:
			msg = *page.Reason
		}
		fail(w, http.StatusConflict, msg)
		return
	}
	c := Conversation{Account: page.Account, ConversationID: page.ID, Entries: page.Entries,
		HasMore: page.HasMore, ResetRequired: page.ResetRequired}
	if c.Entries == nil {
		c.Entries = []map[string]any{}
	}
	if page.Next != nil {
		c.NextCursor = *page.Next
	}
	if page.Before != nil {
		c.BeforeCursor = *page.Before
	}
	b, _ := json.Marshal(c)
	reply(w, r, hash(b), c)
}

// lastLineOf is the last non-empty line of a script's stdout.
func lastLineOf(b []byte) []byte {
	end := len(b)
	for end > 0 && (b[end-1] == '\n' || b[end-1] == ' ' || b[end-1] == '\r') {
		end--
	}
	b = b[:end]
	for i := len(b) - 1; i >= 0; i-- {
		if b[i] == '\n' {
			return b[i+1:]
		}
	}
	return b
}
