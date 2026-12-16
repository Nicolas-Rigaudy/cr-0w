package api

import (
	"encoding/json"
	"net/http"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/contract"
	"crow-core/internal/mission"
)

// linkedMission writes a linked mission (running, no core run) into the store root.
func linkedMission(t *testing.T, root, id string) {
	t.Helper()
	writeFile(t, filepath.Join(root, id, "events.jsonl"), []byte(
		`{"ts":"2026-11-09T08:00:00Z","mission":"`+id+`","type":"created","actor":"owner","data":{"kind":"build","batch":null,"project":"demo","goal":"plan","end_state":"plan committed","gates":[]}}
{"ts":"2026-11-09T08:00:00Z","mission":"`+id+`","type":"state","actor":"core","data":{"from":"preflight","to":"queued"}}
{"ts":"2026-11-09T08:00:00Z","mission":"`+id+`","type":"state","actor":"core","data":{"from":"queued","to":"running","reason":"linked work"}}
`))
}

func feed(s *Server, name, body string) {
	s.ext[name].src.Fetch = func() (any, error) {
		var v any
		return v, json.Unmarshal([]byte(body), &v)
	}
	s.Refresh(name)
}

// item_459 AC2: a mission whose work was a handoff session opens that session, not "no run yet".
func TestMissionConversationFallsBackToItsWork(t *testing.T) {
	id := "20261109-build-demo-es-0123456789"
	for _, tc := range []struct {
		name, dispatch, sessions, want string
	}{
		{"live session", `{"agents":[{"kind":"session","pid":9,"account":"main","session_id":"s-live","mission":"` + id + `"}],"finished":[]}`,
			`{"sessions":[]}`, "conversation --account main --conversation s-live --json"},
		{"finished run, newest", `{"agents":[],"finished":[{"run_id":"r-old","mission":"` + id + `","ended_at":"2026-11-09T09:00:00Z"},{"run_id":"r-new","mission":"` + id + `","ended_at":"2026-11-09T10:00:00Z"}]}`,
			`{"sessions":[]}`, "conversation --run r-new --json"},
		{"parked session", `{"agents":[],"finished":[]}`,
			`{"sessions":[{"conversation_id":"s-parked","account":"spare","mission":"` + id + `","last_event":"2026-11-09T09:00:00Z"}]}`,
			"conversation --account spare --conversation s-parked --json"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s, calls, _ := liveServer(t, func(scriptCall) ([]byte, error) { return []byte(convPage), nil })
			linkedMission(t, s.o.Env.Store.Root(), id)
			feed(s, "dispatch", tc.dispatch)
			feed(s, "sessions", tc.sessions)
			w := do(t, s, call{path: "/api/missions/" + id + "/conversation"})
			if w.Code != http.StatusOK {
				t.Fatalf("%d %s", w.Code, w.Body)
			}
			if got := strings.Join((*calls)[len(*calls)-1].Args, " "); got != tc.want {
				t.Fatalf("args %q want %q", got, tc.want)
			}
		})
	}
}

// A closed handoff session still opens once it left the dispatch scan.
func TestMissionConversationRemembersAClosedSession(t *testing.T) {
	id := "20261109-build-demo-es-0123456789"
	s, calls, _ := liveServer(t, func(scriptCall) ([]byte, error) { return []byte(convPage), nil })
	linkedMission(t, s.o.Env.Store.Root(), id)
	feed(s, "dispatch", `{"agents":[{"kind":"session","pid":9,"account":"main","session_id":"s-gone","mission":"`+id+`"}],"finished":[]}`)
	s.linked.note(s.cached("dispatch"))
	feed(s, "dispatch", `{"agents":[],"finished":[]}`)
	feed(s, "sessions", `{"sessions":[]}`)
	w := do(t, s, call{path: "/api/missions/" + id + "/conversation"})
	if w.Code != http.StatusOK {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if got := strings.Join((*calls)[len(*calls)-1].Args, " "); got != "conversation --account main --conversation s-gone --json" {
		t.Fatalf("args %q", got)
	}
}

// A mission with no work at all answers 409; one with versions shows them as its own conversation.
func TestMissionConversationWithoutWork(t *testing.T) {
	id := "20261109-build-demo-es-0123456789"
	s, calls, _ := liveServer(t, nil)
	linkedMission(t, s.o.Env.Store.Root(), id)
	feed(s, "dispatch", `{"agents":[],"finished":[]}`)
	feed(s, "sessions", `{"sessions":[]}`)
	if w := do(t, s, call{path: "/api/missions/" + id + "/conversation"}); w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), "no work yet") {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if len(*calls) != 0 {
		t.Fatalf("script ran: %v", *calls)
	}
}

func TestOwnConversationOfVersions(t *testing.T) {
	d := mission.MissionDetail{Mission: contract.Mission{ID: "m", Updated: "2026-11-09T10:00:00Z"}, Versions: []mission.VersionEntry{
		{Version: 1, Summary: "Plan written.", Questions: []contract.Question{{ID: "q1", Text: "Ship it?"}}, Answers: []string{"yes"}},
		{Version: 2},
	}}
	c, ok := ownConversation(d)
	if !ok || len(c.Entries) != 2 {
		t.Fatalf("%v %+v", ok, c)
	}
	if c.Entries[0]["role"] != "assistant" || c.Entries[0]["text"] != "Plan written.\n\n- Ship it?" || c.Entries[1]["text"] != "yes" {
		t.Fatalf("%+v", c.Entries)
	}
	if _, ok := ownConversation(mission.MissionDetail{Versions: []mission.VersionEntry{{Version: 1}}}); ok {
		t.Fatal("empty versions make a conversation")
	}
}
