package api

import (
	"os/exec"
	"strings"
	"testing"
	"time"

	"crow-core/contract"
	"crow-core/internal/butler"
)

// item_255 AC1 and AC3: two runs the butler started end within the batch window: one
// note and one butler turn report both, unprompted, and their watches are dropped.
func TestWatchBatchesEndedRunsIntoOneTurn(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	s.o.Now = func() time.Time { return now }
	// First turn: two dispatch_run calls. Later turns only answer.
	script := `#!/bin/sh
echo '{"type":"system","subtype":"init","session_id":"S","tools":[]}'
n=0
while read l; do
  n=$((n+1))
  if [ $n = 1 ]; then
    echo '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"a","name":"mcp__core__dispatch_run","input":{"project":"api"}},{"type":"tool_use","id":"b","name":"mcp__core__dispatch_run","input":{"project":"web"}}]}}'
    echo '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"a","content":"{\"ok\":true,\"run_id\":\"aaaa1111aaaa1111aaaa1111aaaa1111\"}"},{"type":"tool_result","tool_use_id":"b","content":"{\"ok\":true,\"run_id\":\"bbbb2222bbbb2222bbbb2222bbbb2222\"}"}]}}'
  fi
  echo '{"type":"assistant","message":{"content":[{"type":"text","text":"turn '$n'"}]}}'
  echo '{"type":"result","subtype":"success"}'
done
`
	s.o.Butler = butler.New(butler.Options{Dir: t.TempDir(), Now: s.o.Now,
		Pick:   func() (string, error) { return "main", nil },
		Launch: func(string, string) (*exec.Cmd, error) { return exec.Command("sh", "-c", script), nil }})
	defer s.o.Butler.Close()
	if _, err := s.o.Butler.Say("main", "start two runs", "nest", ""); err != nil {
		t.Fatal(err)
	}
	view := func(ok func(butler.View) bool) butler.View {
		t.Helper()
		deadline := time.Now().Add(5 * time.Second)
		for {
			v, _ := s.o.Butler.Get("main", 0)
			if ok(v) {
				return v
			}
			if time.Now().After(deadline) {
				t.Fatalf("view %+v", v)
			}
			time.Sleep(20 * time.Millisecond)
		}
	}
	turns := func(v butler.View) (n int) {
		for _, m := range v.Messages {
			if m.Role == "crow" {
				n++
			}
		}
		return n
	}
	view(func(v butler.View) bool { return turns(v) == 1 && !v.Busy })
	if w := s.o.Butler.Watching()["main"]; len(w) != 2 {
		t.Fatalf("watch %+v", w)
	}

	state := map[string]string{"aaaa1111aaaa1111aaaa1111aaaa1111": "working", "bbbb2222bbbb2222bbbb2222bbbb2222": "working"}
	s.watch.feed = func() ([]contract.WorkItem, map[string]map[string]any, error) {
		var items []contract.WorkItem
		for id, st := range state {
			items = append(items, contract.WorkItem{ID: "run:" + id, Kind: contract.WorkRun, Project: "api", State: st,
				Title: "fix", Why: "run " + st, Source: contract.WorkSource{Section: "dispatch", Ref: id}})
		}
		return items, map[string]map[string]any{"aaaa1111aaaa1111aaaa1111aaaa1111": {"cost_usd": 0.42, "commits": []any{"x"}}}, nil
	}
	s.watchOnce()
	if w := s.o.Butler.Watching()["main"]; w["run:aaaa1111aaaa1111aaaa1111aaaa1111"].State != "working" {
		t.Fatalf("seen state not kept: %+v", w)
	}
	state["aaaa1111aaaa1111aaaa1111aaaa1111"] = "done"
	s.watchOnce()
	now = now.Add(10 * time.Second)
	state["bbbb2222bbbb2222bbbb2222bbbb2222"] = "failed"
	s.watchOnce()
	if v, _ := s.o.Butler.Get("main", 0); turns(v) != 1 {
		t.Fatal("a notice went out inside the batch window")
	}
	now = now.Add(watchBatch)
	s.watchOnce()
	v := view(func(v butler.View) bool { return turns(v) == 2 && !v.Busy })
	var notes []string
	for _, m := range v.Messages {
		if m.Role == "note" {
			notes = append(notes, m.Text)
		}
	}
	want := "run aaaa1111 · api · fix: done, $0.42, 1 commit(s). Report: `crow report aaaa1111`\n" +
		"run bbbb2222 · api · fix: failed (run failed). Report: `crow report bbbb2222`"
	if len(notes) != 1 || notes[0] != want {
		t.Fatalf("notes %q", notes)
	}
	s.watchOnce()
	time.Sleep(100 * time.Millisecond)
	if v, _ := s.o.Butler.Get("main", 0); turns(v) != 2 || len(s.o.Butler.Watching()["main"]) != 0 {
		t.Fatalf("ended runs reported again or still watched: %d turns, %+v", turns(v), s.o.Butler.Watching())
	}
}

// item_255 AC2: a mission that waits on the owner names the question and links the inbox.
func TestNoticeOfAWaitingMission(t *testing.T) {
	it := &contract.WorkItem{ID: "mission:20261201-plan-x-1", Kind: contract.WorkMission, Project: "godot",
		Title: "plan the map", State: "needs", Why: "asks: which tileset?", Source: contract.WorkSource{Ref: "20261201-plan-x-1"}}
	n := notice("mission:20261201-plan-x-1", "needs", it, nil)
	if n.Text != "mission 20261201-plan-x-1 · godot · plan the map: waits on you (asks: which tileset?)" ||
		len(n.Chips) != 2 || n.Chips[1].Href != "/inbox" || !strings.HasPrefix(n.Chips[0].Href, "/missions/") {
		t.Fatalf("%+v", n)
	}
}
