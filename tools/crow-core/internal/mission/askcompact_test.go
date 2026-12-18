package mission

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// DefaultAskCompact mirrors config.DefaultAskCompact.
var DefaultAskCompact = AskCompact{After: 45 * time.Minute, MinTokens: 60_000}

// askAt moves the env clock to the ask's creation plus d.
func askAt(env *Env, a Ask, d time.Duration) {
	t0, _ := time.Parse(time.RFC3339, a.Created)
	now := t0.Add(d)
	env.Now = func() time.Time { return now }
}

func live(ctx int, hot bool, state string) func(AskSession) (SessionCache, bool) {
	return func(AskSession) (SessionCache, bool) {
		return SessionCache{Context: ctx, Hot: hot, State: state, Pid: 100, IdleFor: time.Hour}, true
	}
}

// typed sends a job through the test Deliverer, which records it.
func typed(env Env) CompactSender {
	return func(j CompactJob) error { return env.Deliver(j.Session, j.Text) }
}

func TestLongAskOnBigSessionIsCompactedOnce(t *testing.T) {
	env, got := askEnv(t, nil)
	s := AskSession{Account: "acct", Pid: 4242}
	a := postOne(t, env, s)
	r := DefaultAskCompact

	askAt(&env, a, 44*time.Minute)
	if ids, err := env.CompactAsks(r, live(120_000, true, "idle"), typed(env)); err != nil || len(ids) != 0 || len(*got) != 0 {
		t.Fatalf("before the threshold: %v %v %+v", ids, err, *got)
	}
	askAt(&env, a, 46*time.Minute)
	ids, err := env.CompactAsks(r, live(120_000, true, "idle"), typed(env))
	if err != nil || len(ids) != 1 || len(*got) != 1 || (*got)[0].s != s {
		t.Fatalf("past the threshold: %v %v %+v", ids, err, *got)
	}
	if text := (*got)[0].text; !strings.HasPrefix(text, "/compact ") || !strings.Contains(text, a.ID) {
		t.Fatalf("text %q", text)
	}
	b, _ := env.FindAsk(a.ID)
	if b.Compacted == nil || b.Compacted.State != "sent" || b.Compacted.Context != 120_000 || b.State != "open" {
		t.Fatalf("record %+v state %s", b.Compacted, b.State)
	}
	askAt(&env, a, 50*time.Minute)
	if ids, _ := env.CompactAsks(r, live(120_000, true, "idle"), typed(env)); len(ids) != 0 || len(*got) != 1 {
		t.Fatalf("second pass compacted again: %v", ids)
	}
}

func TestFreshOrSmallAskIsNeverCompacted(t *testing.T) {
	env, got := askEnv(t, nil)
	a := postOne(t, env, AskSession{Account: "acct", Pid: 7})
	r := DefaultAskCompact
	cases := []struct {
		name  string
		after time.Duration
		look  func(AskSession) (SessionCache, bool)
	}{
		{"fresh big", 10 * time.Minute, live(200_000, true, "idle")},
		{"old small", 3 * time.Hour, live(30_000, true, "idle")},
		{"fresh small", time.Minute, live(30_000, true, "idle")},
		{"cold", 2 * time.Hour, live(200_000, false, "idle")},
		{"busy", time.Hour, live(200_000, true, "working")},
		{"recent", time.Hour, func(AskSession) (SessionCache, bool) {
			return SessionCache{Context: 200_000, Hot: true, State: "idle", Pid: 100, IdleFor: 3 * time.Minute}, true
		}},
		{"no terminal", time.Hour, func(AskSession) (SessionCache, bool) {
			return SessionCache{Context: 200_000, Hot: true, State: "idle", IdleFor: time.Hour}, true
		}},
		{"gone", time.Hour, func(AskSession) (SessionCache, bool) { return SessionCache{}, false }},
	}
	for _, c := range cases {
		askAt(&env, a, c.after)
		if ids, err := env.CompactAsks(r, c.look, typed(env)); err != nil || len(ids) != 0 {
			t.Fatalf("%s: compacted %v %v", c.name, ids, err)
		}
	}
	off := r
	off.Off = true
	askAt(&env, a, time.Hour)
	if ids, _ := env.CompactAsks(off, live(200_000, true, "idle"), typed(env)); len(ids) != 0 {
		t.Fatal("off still compacts")
	}
	if len(*got) != 0 {
		t.Fatalf("deliveries %+v", *got)
	}
}

func TestAnsweredOrSessionlessAskIsNotCompacted(t *testing.T) {
	env, got := askEnv(t, nil)
	a := postOne(t, env, AskSession{Account: "acct", Pid: 9})
	if _, err := env.AnswerAsk(a.ID, []string{"1"}, "cli"); err != nil {
		t.Fatal(err)
	}
	b := postOne(t, env, AskSession{})
	askAt(&env, b, 2*time.Hour)
	*got = nil
	if ids, _ := env.CompactAsks(DefaultAskCompact, live(200_000, true, "idle"), typed(env)); len(ids) != 0 || len(*got) != 0 {
		t.Fatalf("compacted %v", ids)
	}
}

func TestFailedCompactionIsRecordedAndNotRetried(t *testing.T) {
	env, got := askEnv(t, errors.New("session gone"))
	a := postOne(t, env, AskSession{Account: "acct", Pid: 5})
	askAt(&env, a, time.Hour)
	if ids, _ := env.CompactAsks(DefaultAskCompact, live(90_000, true, "idle"), typed(env)); len(ids) != 1 {
		t.Fatalf("ids %v", ids)
	}
	b, _ := env.FindAsk(a.ID)
	if b.Compacted == nil || b.Compacted.State != "failed" || b.Compacted.Error == "" {
		t.Fatalf("record %+v", b.Compacted)
	}
	if ids, _ := env.CompactAsks(DefaultAskCompact, live(90_000, true, "idle"), typed(env)); len(ids) != 0 || len(*got) != 1 {
		t.Fatalf("retried %v", ids)
	}
}

func TestSessionInADialogIsNeverCompacted(t *testing.T) {
	env, got := askEnv(t, nil)
	a := postOne(t, env, AskSession{Account: "acct", Pid: 11})
	askAt(&env, a, time.Hour)
	dialog := []SessionCache{
		{Context: 200_000, Hot: true, State: "waiting", Prompt: true, Pid: 100, IdleFor: time.Hour},
		{Context: 200_000, Hot: true, State: "waiting", Reason: "idle_prompt", Prompt: true, Pid: 100, IdleFor: time.Hour},
		{Context: 200_000, Hot: true, State: "waiting", Reason: "permission_prompt", Pid: 100, IdleFor: time.Hour},
		{Context: 200_000, Hot: true, State: "idle", Prompt: true, Pid: 100, IdleFor: time.Hour},
	}
	for i, s := range dialog {
		look := func(AskSession) (SessionCache, bool) { return s, true }
		if ids, err := env.CompactAsks(DefaultAskCompact, look, typed(env)); err != nil || len(ids) != 0 {
			t.Fatalf("case %d compacted %v %v", i, ids, err)
		}
	}
	if len(*got) != 0 {
		t.Fatalf("deliveries %+v", *got)
	}
	idle := func(AskSession) (SessionCache, bool) {
		return SessionCache{Context: 200_000, Hot: true, State: "waiting", Reason: "idle_prompt", Pid: 100, IdleFor: time.Hour}, true
	}
	if ids, _ := env.CompactAsks(DefaultAskCompact, idle, typed(env)); len(ids) != 1 || len(*got) != 1 {
		t.Fatalf("waiting at an empty prompt not compacted: %v", ids)
	}
}

func TestTwoOpenAsksShareOneCompaction(t *testing.T) {
	env, got := askEnv(t, nil)
	s := AskSession{Account: "acct", Pid: 21}
	a := postOne(t, env, s)
	askAt(&env, a, 30*time.Minute)
	b := postOne(t, env, s)
	askAt(&env, a, time.Hour) // a is due, b is still fresh
	ids, err := env.CompactAsks(DefaultAskCompact, live(150_000, true, "idle"), typed(env))
	if err != nil || len(ids) != 2 || len(*got) != 1 {
		t.Fatalf("ids %v err %v sent %+v", ids, err, *got)
	}
	ra, _ := env.FindAsk(a.ID)
	rb, _ := env.FindAsk(b.ID)
	if ra.Compacted == nil || ra.Compacted.State != "sent" || rb.Compacted == nil || rb.Compacted.State != "shared" {
		t.Fatalf("records %+v %+v", ra.Compacted, rb.Compacted)
	}
	askAt(&env, b, 2*time.Hour) // b is now due itself
	if ids, _ := env.CompactAsks(DefaultAskCompact, live(150_000, true, "idle"), typed(env)); len(ids) != 0 || len(*got) != 1 {
		t.Fatalf("second /compact for the same session: %v", ids)
	}
}

func TestAskAnsweredDuringTheSendIsNotRecorded(t *testing.T) {
	env, _ := askEnv(t, nil)
	a := postOne(t, env, AskSession{Account: "acct", Pid: 31})
	askAt(&env, a, time.Hour)
	jobs, err := env.PlanCompactions(DefaultAskCompact, live(150_000, true, "idle"))
	if err != nil || len(jobs) != 1 {
		t.Fatalf("jobs %+v %v", jobs, err)
	}
	if _, err := env.AnswerAsk(a.ID, []string{"1"}, "cli"); err != nil {
		t.Fatal(err)
	}
	if ids, err := env.RecordCompactions(jobs); err != nil || len(ids) != 0 {
		t.Fatalf("recorded on an answered ask: %v %v", ids, err)
	}
}

func TestCdxSendStopsAtItsTimeout(t *testing.T) {
	sleep, err := exec.LookPath("sleep")
	if err != nil {
		t.Skip("no sleep")
	}
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "cdx"), []byte("#!/bin/sh\nexec "+sleep+" 10\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir)
	old := CdxSendTimeout
	CdxSendTimeout = 200 * time.Millisecond
	defer func() { CdxSendTimeout = old }()
	start := time.Now()
	if err := CdxSend(AskSession{Account: "acct", Pid: 1}, "/compact"); err == nil {
		t.Fatal("a stuck send returned no error")
	}
	if d := time.Since(start); d > 5*time.Second {
		t.Fatalf("send took %s", d)
	}
}

func TestFailedSendMarksEveryAskFailed(t *testing.T) {
	env, _ := askEnv(t, nil)
	s := AskSession{Account: "acct", Pid: 41}
	a := postOne(t, env, s)
	b := postOne(t, env, s)
	askAt(&env, a, time.Hour)
	fail := func(CompactJob) error { return errors.New("no pane") }
	if ids, err := env.CompactAsks(DefaultAskCompact, live(150_000, true, "idle"), fail); err != nil || len(ids) != 2 {
		t.Fatalf("ids %v err %v", ids, err)
	}
	for _, id := range []string{a.ID, b.ID} {
		if r, _ := env.FindAsk(id); r.Compacted == nil || r.Compacted.State != "failed" || r.Compacted.Error != "no pane" {
			t.Fatalf("%s record %+v", id, r.Compacted)
		}
	}
}
