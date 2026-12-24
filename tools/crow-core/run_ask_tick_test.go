package main

import (
	"errors"
	"io"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"crow-core/internal/land"
	"crow-core/internal/mission"
)

func TestAskRunArgs(t *testing.T) {
	a := mission.Ask{ID: "a-1", Project: "demo", Title: "Send | it?", From: &mission.AskFrom{Run: "r1", Item: "item_7"},
		Start: &mission.AskStart{Label: "answer-send-1"}, Answer: &mission.AskAnswer{Text: "Rework | it"}}
	got := askRunArgs(a, "/p.md", "/demo.wt/x")
	if slices.Contains(got, "--force") || !slices.Contains(got, "--no-queue") || !slices.Contains(got, "/demo.wt/x") || !slices.Contains(got, "item_7") {
		t.Errorf("args %v", got)
	}
	if rec := askRecordArgs(a); !slices.Contains(rec, "Owner's answer: Rework / it (starts a fresh run)") || !slices.Contains(rec, "Send / it?") {
		t.Errorf("record args %v", rec)
	}
	r := &runAskRun{runs: func() ([]land.Run, error) {
		return []land.Run{{RunID: "r1", Cwd: "/demo.wt/x", Unlanded: 2}, {RunID: "r2", Cwd: "/demo", Unlanded: 1}}, nil
	}}
	if r.worktree("r1") != "/demo.wt/x" || r.worktree("r2") != "" || r.worktree("r3") != "" {
		t.Error("wrong worktree")
	}
}

// The whole path: a run ends with a question, the tick files it, the CLI answers it, the tick starts one run
// and writes the answer once. A post by hand for the same run gives the same ask back.
func TestRunAskPass(t *testing.T) {
	dir := t.TempDir()
	write := func(name, text string) string {
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
		return p
	}
	at := time.Now().Add(-time.Minute).Format(time.RFC3339)
	write("run-signals.jsonl", `{"run_id":"run-1","index":1,"level":"question","text":"Keep the flag?","at":"`+at+`","project":"demo","logics_ref":"item_7"}`+"\n")
	write("run-signals-ended.json", `{"run-1":"`+at+`"}`)
	env := mission.Env{AsksDir: filepath.Join(dir, "asks"), SignalsDir: dir, Now: time.Now,
		Projects: write("projects.yaml", "projects:\n  - name: demo\n    path: "+dir+"\n    scope: personal\n")}
	starts, records := 0, 0
	r := &runAskRun{logf: t.Logf,
		locked: func(f func(mission.Env) error) error { return f(env) },
		launch: func(mission.Ask, string, string) (mission.Started, error) {
			starts++
			return mission.Started{RunID: "run-2"}, nil
		},
		record: func(mission.Ask) error { records++; return nil },
		runs:   func() ([]land.Run, error) { return nil, nil }}
	pass := func() {
		t.Helper()
		if err := r.pass(); err != nil {
			t.Fatal(err)
		}
	}
	cli := func(args ...string) {
		t.Helper()
		if err := askCmd(env, args, func(string) string { return "" }, io.Discard); err != nil {
			t.Fatalf("ask %v: %v", args, err)
		}
	}
	pass()
	cli("post", "--run", "run-1", "--project", "demo", "--title", "Flag", "--summary", "The run asks about the flag.",
		"--question", "Keep it?", "--option", "Keep::as is", "--option", "Drop::cleaner", "--start", "2", "--recommend", "1")
	asks, err := env.ListAsks()
	if err != nil || len(asks) != 1 {
		t.Fatalf("%d asks, %v, want 1", len(asks), err)
	}
	pass()
	if starts != 0 || records != 0 {
		t.Errorf("unanswered: %d starts, %d records", starts, records)
	}
	if _, err := env.AnswerAsk("run:run-1", []string{"2"}, "cli"); err != nil {
		t.Fatal(err)
	}
	record := r.record
	r.record = func(mission.Ask) error { return mission.ErrLater } // a landing runs: the row, then the fresh run, wait
	for range 6 {
		if err := r.pass(); !errors.Is(err, mission.ErrLater) || starts != 0 {
			t.Fatalf("err %v, %d starts before the record", err, starts)
		}
	}
	r.record = func(a mission.Ask) error {
		if starts != 0 {
			t.Error("recorded after the start")
		}
		return record(a)
	}
	pass()
	pass()
	if starts != 1 || records != 1 {
		t.Errorf("%d starts, %d records, want 1 and 1", starts, records)
	}
}
