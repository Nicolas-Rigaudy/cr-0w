package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crow-core/internal/butler"
	"crow-core/internal/mission"
)

func supStatusOf(t *testing.T, s *Server) SupervisorStatus {
	t.Helper()
	w := do(t, s, call{method: http.MethodGet, path: "/api/supervisor/status"})
	if w.Code != http.StatusOK {
		t.Fatalf("status %d %s", w.Code, w.Body)
	}
	var st SupervisorStatus
	if err := json.Unmarshal(w.Body.Bytes(), &st); err != nil {
		t.Fatal(err)
	}
	return st
}

// item_416: the Desk card reads the supervisor's state, its fix log and its limit.
func TestSupervisorStatus(t *testing.T) {
	s, _ := newServer(t)
	if w := do(t, s, call{path: "/api/supervisor/status"}); w.Code != http.StatusNotFound {
		t.Fatalf("no supervisor: %d", w.Code)
	}
	s.o.Supervisor = butler.New(butler.Options{Dir: t.TempDir(), Name: "supervisor"})
	defer s.o.Supervisor.Close()
	s.o.Env.AsksDir = filepath.Join(t.TempDir(), "asks")

	// The children fixture holds one live child.
	st := supStatusOf(t, s)
	if st.State != "supervising" || st.Children != 1 || len(st.Fixes) != 0 || st.Limit != nil {
		t.Fatalf("supervising %+v", st)
	}

	var log strings.Builder
	for i := range 25 {
		fmt.Fprintf(&log, `{"at":"2026-12-16T10:%02d:00+01:00","child":"h-%d","project":"p","cause":"stalled","action":"nudged"}`+"\n", i, i)
	}
	log.WriteString("not json\n")
	writeFile(t, filepath.Join(s.o.StateDir, FixLog), []byte(log.String()))
	st = supStatusOf(t, s)
	if len(st.Fixes) != fixTail || st.Fixes[0].Child != "h-24" || st.Fixes[fixTail-1].Child != "h-5" || st.Fixes[0].Action != "nudged" {
		t.Fatalf("fix tail %+v", st.Fixes)
	}

	if _, err := s.o.Env.PostAsk(mission.AskSpec{Title: "Rebase", Question: "Rebase or merge?", Child: "h-1",
		Options: []mission.AskOption{{Label: "Rebase"}, {Label: "Merge"}}}); err != nil {
		t.Fatal(err)
	}
	if st = supStatusOf(t, s); st.State != "waiting" || st.Asks != 1 {
		t.Fatalf("waiting %+v", st)
	}

	s.o.SupervisorFailure = func() string { return "claude missing" }
	if st = supStatusOf(t, s); st.State != "failed" || st.Failed != "claude missing" {
		t.Fatalf("failed %+v", st)
	}
	s.o.SupervisorFailure = func() string { return "Claude AI usage limit reached" }
	if st = supStatusOf(t, s); st.State != "limit" || st.Limit == nil || st.Limit.Until != "" {
		t.Fatalf("limit from failure %+v", st)
	}
}

func TestSupervisorStatusIdle(t *testing.T) {
	s, _ := newServer(t)
	s.o.Supervisor = butler.New(butler.Options{Dir: t.TempDir(), Name: "supervisor"})
	defer s.o.Supervisor.Close()
	s.ext["children"].src.Fetch = func() (any, error) {
		return map[string]any{"schema": 1.0, "live": 0.0, "children": []any{}}, nil
	}
	s.Refresh("children")
	if st := supStatusOf(t, s); st.State != "idle" || st.Children != 0 {
		t.Fatalf("idle %+v", st)
	}
}

// A limit on the pinned account holds the session: the card shows when it is back.
func TestSupervisorStatusLimit(t *testing.T) {
	s, _ := newServer(t)
	dir := t.TempDir()
	script := filepath.Join(dir, "claude.sh")
	body := `#!/bin/sh
echo '{"type":"system","subtype":"init","session_id":"S","tools":[]}'
while IFS= read -r line; do
  echo '{"type":"result","subtype":"success","is_error":true,"result":"Claude AI usage limit reached|4102444800","session_id":"S"}'
done
`
	if err := os.WriteFile(script, []byte(body), 0o755); err != nil {
		t.Fatal(err)
	}
	m := butler.New(butler.Options{Dir: t.TempDir(), Name: "supervisor",
		Launch: func(account, resume string) (*exec.Cmd, error) { return exec.Command(script, account), nil }})
	defer m.Close()
	s.o.Supervisor = m
	if err := m.SetAccount(supervisorConv, "a1"); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Say(supervisorConv, "check the runs", "core", ""); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(5 * time.Second)
	for {
		if ls, _ := m.Limits(supervisorConv); len(ls) > 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("no limit recorded")
		}
		time.Sleep(20 * time.Millisecond)
	}
	st := supStatusOf(t, s)
	if st.State != "limit" || st.Limit == nil || st.Limit.Account != "a1" || st.Limit.Until != time.Unix(4102444800, 0).Format(time.RFC3339) {
		t.Fatalf("limit %+v %+v", st, st.Limit)
	}
}
