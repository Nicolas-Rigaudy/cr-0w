package mission

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const (
	runA = "aaaa0000aaaa0000aaaa0000aaaa0000"
	runB = "bbbb0000bbbb0000bbbb0000bbbb0000"
)

// runAskEnv has one ended run with a question signal per text, at the fixed clock.
func runAskEnv(t *testing.T, texts map[string]string) (Env, *[]sent) {
	t.Helper()
	env, got := askEnv(t, nil)
	env.SignalsDir = t.TempDir()
	ended := map[string]string{}
	var lines []byte
	for id, text := range texts {
		b, _ := json.Marshal(map[string]any{"run_id": id, "index": 1, "level": "question", "text": text,
			"at": "2026-11-09T12:00:00+01:00", "project": "cr-0w", "label": "build", "logics_ref": "item_007"})
		lines = append(append(lines, b...), '\n')
		ended[id] = "2026-11-09T13:00:00+01:00"
	}
	b, _ := json.Marshal(ended)
	for name, data := range map[string][]byte{"run-signals.jsonl": lines, "run-signals-ended.json": b} {
		if err := os.WriteFile(filepath.Join(env.SignalsDir, name), data, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return env, got
}

func fileOne(t *testing.T, env Env) Ask {
	t.Helper()
	filed, err := env.FileRunQuestions()
	if err != nil || len(filed) != 1 {
		t.Fatalf("filed %d asks, err %v, want 1", len(filed), err)
	}
	return filed[0]
}

const optioned = "The draft is ready. Send it now? || record: Keep it::wait for Monday || start: Rework it::new tone || default: 1 || file: /v/draft.md"

// AC1: one ask with text, options, default and links; the supervisor's own post gives it back.
func TestEndedRunQuestionIsOneAsk(t *testing.T) {
	env, _ := runAskEnv(t, map[string]string{runA: optioned})
	a := fileOne(t, env)
	if a.Question != "The draft is ready. Send it now?" || a.Title != "Send it now?" || a.Recommend != 1 || len(a.Options) != 2 {
		t.Errorf("ask %+v", a)
	}
	if a.From.Run != runA || a.From.Item != "item_007" || len(a.From.Files) != 1 || !strings.Contains(a.Summary, "/v/draft.md") {
		t.Errorf("from %+v, summary %q", a.From, a.Summary)
	}
	if d := a.Options[0].Description; !strings.HasPrefix(d, "Only records.") {
		t.Errorf("record option reads %q", d)
	}
	if d := a.Options[1].Description; !strings.HasPrefix(d, "Starts a fresh run.") {
		t.Errorf("start option reads %q", d)
	}
	if again, err := env.FileRunQuestions(); err != nil || len(again) != 0 {
		t.Errorf("second pass filed %d, %v", len(again), err)
	}
	from, err := env.RunFrom(runA[:8], "", nil)
	if err != nil {
		t.Fatal(err)
	}
	b, err := env.PostAsk(AskSpec{Title: "Other words", Question: "Send?", Project: "cr-0w", From: from})
	if err != nil || b.ID != a.ID {
		t.Errorf("supervisor's post made %s (%v), want %s", b.ID, err, a.ID)
	}
}

// The supervisor files first, a run still going and an old run file nothing more.
func TestRunQuestionsThatFileNothing(t *testing.T) {
	env, _ := runAskEnv(t, map[string]string{runA: "Keep it?"})
	from, err := env.RunFrom(runA, "", nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := env.PostAsk(AskSpec{Title: "Mine", Question: "Keep it, really?", Project: "cr-0w", From: from}); err != nil {
		t.Fatal(err)
	}
	if filed, err := env.FileRunQuestions(); err != nil || len(filed) != 0 {
		t.Errorf("filed %d next to the supervisor's ask, %v", len(filed), err)
	}
	for name, ended := range map[string]string{"live": `{}`, "old": `{"` + runB + `":"2026-11-01T13:00:00+01:00"}`} {
		env, _ := runAskEnv(t, map[string]string{runB: "Keep it?"})
		if err := os.WriteFile(filepath.Join(env.SignalsDir, "run-signals-ended.json"), []byte(ended), 0o600); err != nil {
			t.Fatal(err)
		}
		if filed, err := env.FileRunQuestions(); err != nil || len(filed) != 0 {
			t.Errorf("%s run filed %d, %v", name, len(filed), err)
		}
	}
}

// AC2 and AC7: no answer starts nothing; a recording one starts nothing, closes the ask and is written once.
func TestRecordingAnswerStartsNothing(t *testing.T) {
	env, got := runAskEnv(t, map[string]string{runA: "Keep the flag? Default: yes."})
	a := fileOne(t, env)
	if len(a.Options) != 2 || a.Options[0].Starts || !a.Options[1].Starts || a.Recommend != 1 {
		t.Fatalf("generated options %+v", a.Options)
	}
	records := 0
	rec := func(x Ask) error { records++; return nil }
	if jobs, err := env.ClaimStarts(); err != nil || len(jobs) != 0 {
		t.Errorf("unanswered: %d starts, %v", len(jobs), err)
	}
	if err := env.RecordAnswers(rec); err != nil || records != 0 {
		t.Errorf("unanswered: %d records, %v", records, err)
	}
	if qs, _ := env.RunQuestions(); qs[runA].State != "open" {
		t.Errorf("Desk ask %+v, want open", qs[runA])
	}
	a, err := env.AnswerAsk(a.ID, []string{"1"}, "cli")
	if err != nil || a.State != "answered" || a.Start != nil {
		t.Fatalf("answer: %+v, %v", a, err)
	}
	if jobs, _ := env.ClaimStarts(); len(jobs) != 0 || len(*got) != 0 {
		t.Errorf("%d starts, %d messages, want none", len(jobs), len(*got))
	}
	for range 2 {
		if err := env.RecordAnswers(rec); err != nil {
			t.Fatal(err)
		}
	}
	if records != 1 {
		t.Errorf("recorded %d times, want 1", records)
	}
	if qs, _ := env.RunQuestions(); len(qs) != 0 {
		t.Errorf("Desk still shows %+v", qs)
	}
}

func answeredStart(t *testing.T) (Env, Ask) {
	t.Helper()
	env, _ := runAskEnv(t, map[string]string{runA: optioned})
	a, err := env.AnswerAsk(fileOne(t, env).ID, []string{"2"}, "cli")
	if err != nil || a.Start == nil || a.Start.State != StartPending {
		t.Fatalf("answer: %+v, %v", a.Start, err)
	}
	return env, a
}

// AC3: one launch for a double tap and a restart, on a prompt of its own.
func TestStartingAnswerLaunchesOnce(t *testing.T) {
	env, a := answeredStart(t)
	if _, err := env.AnswerAsk(a.ID, []string{"2"}, "cli"); err == nil {
		t.Error("a second tap was taken")
	}
	jobs, err := env.ClaimStarts()
	if err != nil || len(jobs) != 1 {
		t.Fatalf("%d jobs, %v", len(jobs), err)
	}
	b, _ := os.ReadFile(jobs[0].Prompt)
	for _, want := range []string{"Send it now?", "Rework it", "item_007", "/v/draft.md"} {
		if !strings.Contains(string(b), want) {
			t.Errorf("prompt misses %q:\n%s", want, b)
		}
	}
	if strings.Contains(string(b), runA) {
		t.Error("prompt names the old run")
	}
	if jobs, _ := env.ClaimStarts(); len(jobs) != 0 { // a new core during the launch
		t.Error("claimed twice")
	}
	if err := env.SettleStart(a.ID, Started{RunID: runB}, nil); err != nil {
		t.Fatal(err)
	}
	if jobs, _ := env.ClaimStarts(); len(jobs) != 0 {
		t.Error("started again after the launch")
	}
	if a, _ = env.FindAsk(RunRef + runA); a.Start.State != StartDone || a.Start.Run != runB {
		t.Errorf("start %+v", a.Start)
	}
}

// A core that died during the launch: the ledger proves the run, else the start fails and stays off.
func TestClaimLeftByADeadCore(t *testing.T) {
	for _, launched := range []bool{true, false} {
		env, a := answeredStart(t)
		if _, err := env.ClaimStarts(); err != nil {
			t.Fatal(err)
		}
		old := env.Now().Add(-time.Hour)
		if err := os.Chtimes(env.claimFile(a.ID), old, old); err != nil {
			t.Fatal(err)
		}
		want := StartFailed
		if launched {
			want = StartDone
			row := `{"run_id":"` + runB + `","label":"` + a.Start.Label + `"}` + "\n"
			if err := os.WriteFile(filepath.Join(env.SignalsDir, "runs.jsonl"), []byte(row), 0o600); err != nil {
				t.Fatal(err)
			}
		}
		if jobs, err := env.ClaimStarts(); err != nil || len(jobs) != 0 {
			t.Errorf("launched %v: %d jobs, %v", launched, len(jobs), err)
		}
		if a, _ = env.FindAsk(a.ID); a.Start.State != want {
			t.Errorf("launched %v: %+v, want %s", launched, a.Start, want)
		}
	}
}

// AC6: a refusal for lack of room waits, the outward gate's refusal ends the start and shows on Desk.
func TestRefusedStart(t *testing.T) {
	env, a := answeredStart(t)
	for i, code := range []string{"no_room", "outward_action"} {
		if jobs, err := env.ClaimStarts(); err != nil || len(jobs) != 1 {
			t.Fatalf("try %d: %d jobs, %v", i, len(jobs), err)
		}
		if err := env.SettleStart(a.ID, Started{}, &DispatchError{Code: code, Message: code}); err != nil {
			t.Fatal(err)
		}
	}
	if jobs, _ := env.ClaimStarts(); len(jobs) != 0 {
		t.Error("a refused outward start was tried again")
	}
	if qs, _ := env.RunQuestions(); qs[runA].State != "failed" || qs[runA].Reason == "" {
		t.Errorf("Desk ask %+v, want failed", qs[runA])
	}
}

// AC5: an ask of a live session has no start and no starting option.
func TestSessionAskHasNoStart(t *testing.T) {
	env, got := askEnv(t, nil)
	a := postOne(t, env, AskSession{Account: "acct", Pid: 42})
	a, err := env.AnswerAsk(a.ID, []string{"1"}, "cli")
	if err != nil || a.Start != nil || a.From != nil || len(*got) != 1 {
		t.Errorf("ask %+v, %d sent, %v", a, len(*got), err)
	}
	_, err = env.PostAsk(AskSpec{Title: "T", Question: "Q?", Project: "cr-0w", Options: []AskOption{{Label: "x", Starts: true}}})
	if err == nil || !strings.Contains(err.Error(), "--run") {
		t.Errorf("a session ask with a starting option: %v", err)
	}
}
