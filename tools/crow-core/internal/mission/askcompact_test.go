package mission

import (
	"errors"
	"strings"
	"testing"
	"time"
)

// askAt moves the env clock to the ask's creation plus d.
func askAt(env *Env, a Ask, d time.Duration) {
	t0, _ := time.Parse(time.RFC3339, a.Created)
	now := t0.Add(d)
	env.Now = func() time.Time { return now }
}

func live(ctx int, hot bool, state string) func(AskSession) (SessionCache, bool) {
	return func(AskSession) (SessionCache, bool) { return SessionCache{Context: ctx, Hot: hot, State: state}, true }
}

func TestLongAskOnBigSessionIsCompactedOnce(t *testing.T) {
	env, got := askEnv(t, nil)
	s := AskSession{Account: "acct", Pid: 4242}
	a := postOne(t, env, s)
	r := DefaultAskCompact

	askAt(&env, a, 44*time.Minute)
	if ids, err := env.CompactAsks(r, live(120_000, true, "waiting")); err != nil || len(ids) != 0 || len(*got) != 0 {
		t.Fatalf("before the threshold: %v %v %+v", ids, err, *got)
	}
	askAt(&env, a, 46*time.Minute)
	ids, err := env.CompactAsks(r, live(120_000, true, "waiting"))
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
	if ids, _ := env.CompactAsks(r, live(120_000, true, "waiting")); len(ids) != 0 || len(*got) != 1 {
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
		{"fresh big", 10 * time.Minute, live(200_000, true, "waiting")},
		{"old small", 3 * time.Hour, live(30_000, true, "waiting")},
		{"fresh small", time.Minute, live(30_000, true, "waiting")},
		{"cold", 2 * time.Hour, live(200_000, false, "idle")},
		{"busy", time.Hour, live(200_000, true, "working")},
		{"gone", time.Hour, func(AskSession) (SessionCache, bool) { return SessionCache{}, false }},
	}
	for _, c := range cases {
		askAt(&env, a, c.after)
		if ids, err := env.CompactAsks(r, c.look); err != nil || len(ids) != 0 {
			t.Fatalf("%s: compacted %v %v", c.name, ids, err)
		}
	}
	off := r
	off.Off = true
	askAt(&env, a, time.Hour)
	if ids, _ := env.CompactAsks(off, live(200_000, true, "waiting")); len(ids) != 0 {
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
	if ids, _ := env.CompactAsks(DefaultAskCompact, live(200_000, true, "waiting")); len(ids) != 0 || len(*got) != 0 {
		t.Fatalf("compacted %v", ids)
	}
}

func TestFailedCompactionIsRecordedAndNotRetried(t *testing.T) {
	env, got := askEnv(t, errors.New("session gone"))
	a := postOne(t, env, AskSession{Account: "acct", Pid: 5})
	askAt(&env, a, time.Hour)
	if ids, _ := env.CompactAsks(DefaultAskCompact, live(90_000, true, "idle")); len(ids) != 1 {
		t.Fatalf("ids %v", ids)
	}
	b, _ := env.FindAsk(a.ID)
	if b.Compacted == nil || b.Compacted.State != "failed" || b.Compacted.Error == "" {
		t.Fatalf("record %+v", b.Compacted)
	}
	if ids, _ := env.CompactAsks(DefaultAskCompact, live(90_000, true, "idle")); len(ids) != 0 || len(*got) != 1 {
		t.Fatalf("retried %v", ids)
	}
}
