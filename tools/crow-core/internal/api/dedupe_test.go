package api

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"crow-core/internal/mission"
)

// Fixture from item_380: a conversation resumed while its old process still runs
// (two pids, one session_id), the same pid listed twice, and a run seen twice.
const dupesDispatch = `{"agents": [
  {"kind": "session", "pid": 11, "session_id": "conv-a", "cwd": "/p/cr-0w", "project": "cr-0w", "state": "idle", "started_at": "2026-12-17T08:00:00Z"},
  {"kind": "session", "pid": 12, "session_id": "conv-a", "cwd": "/p/cr-0w", "project": "cr-0w", "state": "working", "started_at": "2026-12-17T09:00:00Z"},
  {"kind": "session", "pid": 13, "session_id": "conv-b", "cwd": "/p/cr-0w", "project": "cr-0w", "state": "waiting", "started_at": "2026-12-17T07:00:00Z"},
  {"kind": "session", "pid": 14, "session_id": "conv-b", "cwd": "/p/cr-0w", "project": "cr-0w", "state": "working", "started_at": "2026-12-17T10:00:00Z"},
  {"kind": "session", "pid": 15, "cwd": "/p/cr-0w", "project": "cr-0w", "state": "working"},
  {"kind": "session", "pid": 15, "cwd": "/p/cr-0w", "project": "cr-0w", "state": "working"},
  {"kind": "run", "pid": 21, "run_id": "r1", "session_id": "s21", "cwd": "/p/cr-0w", "project": "cr-0w", "state": "working", "started_at": "2026-12-17T08:00:00Z"},
  {"kind": "run", "pid": 22, "run_id": "r1", "session_id": "s22", "cwd": "/p/cr-0w", "project": "cr-0w", "state": "working", "started_at": "2026-12-17T08:30:00Z"},
  {"kind": "session", "pid": 31, "session_id": "conv-c", "cwd": "/p/cr-0w", "project": "cr-0w", "state": "working"}
]}`

func dupesServer(t *testing.T) *Server {
	t.Helper()
	srv := New(Options{Env: mission.Env{}, Now: func() time.Time { return time.Date(2026, 12, 17, 12, 0, 0, 0, time.UTC) },
		Sources: []Source{{Name: "dispatch", TTL: time.Hour, Fetch: func() (any, error) {
			var v any
			return v, json.Unmarshal([]byte(dupesDispatch), &v)
		}}}})
	srv.Refresh("dispatch")
	return srv
}

// One row per session in the dispatch section every reader gets.
func TestDispatchDedupesSessions(t *testing.T) {
	srv := dupesServer(t)
	sec := srv.readExt(srv.ext["dispatch"])
	var pids []string
	for _, x := range sec.Data.(map[string]any)["agents"].([]any) {
		pids = append(pids, str(x.(map[string]any), "pid"))
	}
	// conv-a keeps the newest (12), conv-b the one waiting on the owner (13),
	// pid 15 once, run r1 the newest (22), conv-c untouched.
	if got := strings.Join(pids, ","); got != "12,13,15,22,31" {
		t.Fatalf("pids = %s", got)
	}
	if sec.Version == srv.extSection(srv.ext["dispatch"], false).Version {
		t.Fatal("a deduped body must carry its own version")
	}
	raw := srv.extSection(srv.ext["dispatch"], false)
	if n := len(raw.Data.(map[string]any)["agents"].([]any)); n != 9 {
		t.Fatalf("the cached body changed: %d agents", n)
	}
}

// The work feed (Desk, Projects) shows each live session once.
func TestWorkFeedHasNoDuplicateSessions(t *testing.T) {
	srv, _ := newServer(t)
	srv.ext["dispatch"].src.Fetch = func() (any, error) {
		var v any
		return v, json.Unmarshal([]byte(dupesDispatch), &v)
	}
	srv.Refresh("dispatch")
	sec, err := srv.work()
	if err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(sec.Data)
	var feed struct {
		Items []struct {
			ID string `json:"id"`
		}
	}
	if err := json.Unmarshal(b, &feed.Items); err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	live := 0
	for _, it := range feed.Items {
		if seen[it.ID] {
			t.Fatalf("duplicate item %s", it.ID)
		}
		seen[it.ID] = true
		if strings.HasPrefix(it.ID, "session:") || strings.HasPrefix(it.ID, "run:") {
			live++
		}
	}
	if live != 5 {
		t.Fatalf("live items = %d, want 5: %s", live, b)
	}
}

// Nothing to drop: the section comes back as it was.
func TestDedupeLeavesUniqueAgents(t *testing.T) {
	in := Section{Version: "v1", Data: map[string]any{"agents": []any{
		map[string]any{"pid": float64(1), "session_id": "a"},
		map[string]any{"pid": float64(2), "session_id": "b"},
	}}}
	if out := dedupeAgents(in); out.Version != "v1" {
		t.Fatalf("version moved: %s", out.Version)
	}
}

// A pending prompt on the older process of a resumed session keeps that row: prompts
// merge before dedupe, so the waiting row wins.
func TestDedupeKeepsTheRowWithAPrompt(t *testing.T) {
	dispatch := map[string]any{"agents": []any{
		map[string]any{"kind": "session", "provider": "claude", "pid": float64(41), "session_id": "conv-d", "state": "idle", "started_at": "2026-12-17T08:00:00Z"},
		map[string]any{"kind": "session", "provider": "claude", "pid": float64(42), "session_id": "conv-d", "state": "working", "started_at": "2026-12-17T09:00:00Z"},
	}}
	prompts := map[string]any{"prompts": map[string]any{"41": map[string]any{"id": "p", "tool": "Bash"}}}
	srv := New(Options{Env: mission.Env{}, Sources: []Source{
		{Name: "dispatch", TTL: time.Hour, Fetch: func() (any, error) { return dispatch, nil }},
		{Name: PromptsSection, TTL: time.Hour, Fetch: func() (any, error) { return prompts, nil }},
	}})
	srv.Refresh("dispatch")
	srv.Refresh(PromptsSection)
	agents := srv.readExt(srv.ext["dispatch"]).Data.(map[string]any)["agents"].([]any)
	if len(agents) != 1 || str(agents[0].(map[string]any), "pid") != "41" {
		t.Fatalf("agents = %v, want only pid 41 with its prompt", agents)
	}
}
