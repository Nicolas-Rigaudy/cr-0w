package main

import (
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crow-core/internal/mission"
)

// A held session becomes one open Inbox ask with no chat, supervisor or butler involved, and the ask
// closes when the session moves (item_531). An ask the owner answered stays answered.
func TestHeldSessionOpensAndClosesAnInboxAsk(t *testing.T) {
	home := t.TempDir()
	env := mission.Env{AsksDir: filepath.Join(home, "asks"), Now: time.Now}
	row := map[string]any{"kind": "session", "session_id": "s1", "pid": 42.0, "account": "main", "project": "app",
		"title": strings.Repeat("You are the driver ", 8), "state": "waiting", "state_reason": "permission_prompt", "last_activity_s": 900.0,
		"prompt": map[string]any{"id": "p1"}}
	var told []string
	r := newProgressRun(home, env, func() (map[string]any, error) { return map[string]any{"agents": []any{row}}, nil },
		func(title, _ string) { told = append(told, title) }, t.Logf)
	<-r.kick()
	<-r.kick()
	asks, err := env.ListAsks()
	if err != nil || len(asks) != 1 || asks[0].State != "open" || !strings.Contains(asks[0].Summary, "/desk/42") || len(told) != 1 ||
		asks[0].Prompt != "prompt:42:p1" {
		t.Fatalf("asks %+v (%v), told %q", asks, err, told)
	}
	row["state"] = "working"
	<-r.kick()
	if a, err := env.FindAsk(asks[0].ID); err != nil || a.State != "dropped" {
		t.Errorf("ask %+v (%v), want dropped", a, err)
	}
	row["state"] = "waiting"
	<-r.kick()
	if asks, _ = env.ListAsks(); len(asks) != 2 {
		t.Fatalf("a new hold needs a new ask: %d", len(asks))
	}
	for _, a := range asks {
		if a.State == "open" {
			if _, err := env.AnswerAsk(a.ID, []string{"done"}, "nest"); err != nil {
				t.Fatal(err)
			}
		}
	}
	row["state"] = "working"
	<-r.kick()
	if b, err := r.watch.Pass(map[string]any{}); err != nil || len(b) != 0 {
		t.Errorf("after the answer: %+v (%v)", b, err)
	}
}
