package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crow-core/internal/autopilot"
	"crow-core/internal/land"
	"crow-core/internal/mission"
)

// A prep item through the real Inbox asks: one ask with the doc attached, the owner's answer
// read back, the next round on the same worktree, landing held in between (item_524 AC2).
func TestPrepThroughTheInbox(t *testing.T) {
	home := t.TempDir()
	env := mission.Env{AsksDir: filepath.Join(home, "asks"), NotesDir: filepath.Join(home, "vault"), Now: time.Now}
	st := autopilot.NewStore(home)
	if err := st.Set("alpha", true); err != nil {
		t.Fatal(err)
	}
	d := autopilotDeps(home, "", env, func() (int, int, error) { return 0, 2, nil })
	d.Fit = nil // no crow-runs in this home
	d.Ready = func() ([]autopilot.Item, error) {
		return []autopilot.Item{{Project: "alpha", Ref: "item_001_a", Title: "Colours", Path: "/a.md", Gate: "prep"}}, nil
	}
	var labels, trees []string
	d.Dispatch = func(_ autopilot.Item, label, _, wt string) (autopilot.Result, error) {
		labels, trees = append(labels, label), append(trees, wt)
		return autopilot.Result{RunID: label}, nil
	}
	tick := func() {
		t.Helper()
		if _, err := autopilot.Tick(st, d); err != nil {
			t.Fatal(err)
		}
	}
	tick()
	q := filepath.Join(home, "local", "state", "autopilot", "prep", "alpha", "item_001_a", "questions.v1.md")
	if err := os.WriteFile(q, []byte("1. Blue or red?"), 0o644); err != nil {
		t.Fatal(err)
	}
	old := time.Now().Add(-5 * time.Minute)
	_ = os.Chtimes(q, old, old)
	tick()
	asks, err := env.ListAsks()
	if err != nil || len(asks) != 1 || len(asks[0].Attachments) != 1 || asks[0].Project != "alpha" {
		t.Fatalf("asks %+v: %v", asks, err)
	}
	if doc, _ := os.ReadFile(asks[0].Attachments[0]); !strings.Contains(string(doc), "Blue or red?") {
		t.Fatalf("doc %q", doc)
	}
	if docs, _ := filepath.Glob(filepath.Join(home, "vault", "Drafts", "*.md")); len(docs) != 1 {
		t.Fatalf("vault docs %v", docs)
	}
	lands := finishedItems(st, land.Deps{Finished: func() ([]land.Run, error) {
		return []land.Run{{Project: "alpha", Label: "autopilot-item_001_a"}, {Project: "alpha", Label: "autopilot-item_002"}}, nil
	}})
	if runs, err := lands.Finished(); err != nil || len(runs) != 1 || runs[0].Label != "autopilot-item_002" {
		t.Fatalf("landable %+v: %v", runs, err)
	}
	if _, err := env.AnswerAsk(asks[0].ID, []string{"item_001 1: blue"}, "nest"); err != nil {
		t.Fatal(err)
	}
	tick()
	if strings.Join(labels, " ") != "autopilot-item_001_a autopilot-item_001_a-r2" || trees[0] != trees[1] {
		t.Fatalf("labels %v worktrees %v", labels, trees)
	}
}

// The time of the owner's answer reaches the tick: a yes and a not now both count from it.
func TestAskStateCarriesTheAnswerTime(t *testing.T) {
	at := time.Date(2026, 12, 22, 21, 0, 0, 0, time.UTC)
	env := mission.Env{AsksDir: t.TempDir(), Now: func() time.Time { return at }}
	id, err := postAutopilotAsk(env)(autopilot.AskDoc{Title: "Start?", Summary: "s", Question: "Start?", Recommend: 1,
		Options: []autopilot.AskOption{{Label: "Start now", Why: "w"}, {Label: "Not now", Why: "w"}}})
	if err != nil {
		t.Fatal(err)
	}
	at = at.Add(3 * time.Hour)
	if _, err := env.AnswerAsk(id, []string{"1"}, "nest"); err != nil {
		t.Fatal(err)
	}
	if r, err := autopilotAskState(env)(id); err != nil || !r.At.Equal(at) || len(r.Picks) != 1 {
		t.Fatalf("reply %+v: %v", r, err)
	}
}

func TestAutopilotLogsSkippedNextToAnError(t *testing.T) {
	lines := make(chan string, 2)
	a := &autopilotRun{logf: func(f string, v ...any) { lines <- fmt.Sprintf(f, v...) }, run: func() (autopilot.Report, error) {
		return autopilot.Report{Skipped: []string{"held"}}, errors.New("slots")
	}}
	a.kick()
	for _, want := range []string{"autopilot: slots", "autopilot: skipped held"} {
		select {
		case got := <-lines:
			if got != want {
				t.Fatalf("%q, want %q", got, want)
			}
		case <-time.After(5 * time.Second):
			t.Fatalf("no line %q", want)
		}
	}
}
