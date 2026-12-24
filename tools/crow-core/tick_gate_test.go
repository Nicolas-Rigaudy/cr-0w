package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"crow-core/internal/config"
	"crow-core/internal/mission"
	"crow-core/internal/queue"
	"crow-core/internal/store"
)

func TestTickGate(t *testing.T) {
	now := time.Date(2026, 11, 10, 9, 0, 0, 0, time.UTC)
	var active, busy bool
	sig := "a"
	g := &tickGate{active: func() bool { return active }, busy: func() bool { return busy },
		sig: func() string { return sig }, now: func() time.Time { return now }}
	step := func(what string, quiet bool) {
		t.Helper()
		now = now.Add(2 * time.Minute)
		if got := g.quiet(); got != quiet {
			t.Errorf("%s: quiet %v, want %v", what, got, quiet)
		}
	}
	step("the first pass", false)
	step("nothing moved", true)
	sig = "b"
	step("a file moved", false)
	step("it stands still", true)
	active = true
	step("a client", false)
	active, busy = false, true
	step("work under way", false)
	busy = false
	for range 14 { // 28 min after the last full pass
		step("nothing going on", true)
	}
	step("quietMax", false)
	step("after it", true)
}

// A quiet pass runs the feed and the script-free steps only.
func TestQuietPass(t *testing.T) {
	got := ""
	tk := &ticker{quiet: func() bool { return true }, always: func() { got += "always " },
		settle: func() { got += "settle " }, observe: func() error { got += "observe "; return nil },
		feed: func() error { got += "feed"; return nil }}
	tk.pass()
	if got != "always feed" {
		t.Errorf("quiet pass ran %q", got)
	}
}

func TestPendingWorkCountsAMission(t *testing.T) {
	env, _ := liveEnv(t) // it holds a running mission
	if !pendingWork(t.TempDir(), env, config.DefaultAskCompact, env.Now()) {
		t.Error("a running mission is pending work")
	}
}

// Only a queue row a tick can act on is pending work: the others stay for days (item_375).
func TestPendingWorkCountsActionableQueueRows(t *testing.T) {
	db, err := store.Open(filepath.Join(t.TempDir(), "core.db"), t.TempDir(), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	now := time.Date(2026, 11, 10, 9, 0, 0, 0, time.UTC)
	env := mission.Env{Store: db, Now: func() time.Time { return now }}
	past, later := now.Add(-time.Minute).Format(time.RFC3339), now.Add(time.Hour).Format(time.RFC3339)
	for _, c := range []struct {
		what string
		rows []queue.Entry
		want bool
	}{
		{"an empty queue", nil, false},
		{"a start due at once", []queue.Entry{{Type: queue.TypeStart, When: queue.Next}}, true},
		{"a failed start", []queue.Entry{{Type: queue.TypeStart, When: queue.Next, Failed: past}}, false},
		{"a start for tonight", []queue.Entry{{Type: queue.TypeStart, When: queue.Tonight, NotBefore: later}}, false},
		{"a daily start not yet due", []queue.Entry{{Type: queue.TypeStart, When: queue.Daily, NotBefore: later}}, false},
		{"a daily start due", []queue.Entry{{Type: queue.TypeStart, When: queue.Daily, NotBefore: past}}, true},
		{"a failed daily start not yet due", []queue.Entry{{Type: queue.TypeStart, When: queue.Daily, NotBefore: later, Failed: past}}, false},
		{"a failed daily start due again", []queue.Entry{{Type: queue.TypeStart, When: queue.Daily, NotBefore: past, Failed: past}}, true},
		{"a launch waiting for room", []queue.Entry{{Type: queue.TypeLaunch, When: queue.Next}}, true},
		{"a failed launch", []queue.Entry{{Type: queue.TypeLaunch, When: queue.Next, Failed: past}}, false},
		{"a job", []queue.Entry{{Type: queue.TypeJob, When: queue.Tonight}}, false},
		{"a due start behind a failed one", []queue.Entry{{Type: queue.TypeStart, Failed: past}, {Type: queue.TypeStart}}, true},
	} {
		home := t.TempDir()
		file := queue.NewStore(filepath.Join(home, "local", "state")).Path
		b, err := json.Marshal(map[string]any{"version": 1, "entries": c.rows})
		if err != nil {
			t.Fatal(err)
		}
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, b, 0o644); err != nil {
			t.Fatal(err)
		}
		if got := pendingWork(home, env, config.DefaultAskCompact, now); got != c.want {
			t.Errorf("%s: pending %v, want %v", c.what, got, c.want)
		}
	}
}

// A wake the butler has not heard keeps the passes full, until the period runs out of time.
func TestPendingWorkCountsAnAwayWake(t *testing.T) {
	db, err := store.Open(filepath.Join(t.TempDir(), "core.db"), t.TempDir(), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	now := time.Date(2026, 11, 10, 9, 0, 0, 0, time.UTC)
	env := mission.Env{Store: db, Now: func() time.Time { return now }}
	home := t.TempDir()
	check := func(what string, want bool) {
		t.Helper()
		if got := pendingWork(home, env, config.DefaultAskCompact, now); got != want {
			t.Errorf("%s: pending %v, want %v", what, got, want)
		}
	}
	put(t, filepath.Join(awayDir(home), "mode.json"), `{"until":"2026-11-10T10:00:00+00:00"}`)
	check("away with nothing to say", false)
	put(t, filepath.Join(awayDir(home), "wakes", "1.txt"), "failed twice")
	check("a wake waits", true)
	now = now.Add(time.Hour)
	check("the time is over", false)
}

func TestOnBattery(t *testing.T) {
	dir := t.TempDir()
	now := time.Now()
	write := func(p, v string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Join(dir, filepath.Dir(p)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, p), []byte(v+"\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	off := onBattery(dir, func() time.Time { return now })
	check := func(what string, want bool) {
		t.Helper()
		now = now.Add(time.Minute)
		if off() != want {
			t.Errorf("%s: on battery %v", what, !want)
		}
	}
	check("no supply", false)
	write("AC/type", "Mains")
	write("AC/online", "0")
	check("unplugged", true)
	write("AC/online", "1")
	check("plugged", false)
}

func TestRunsAndSessionsStayFresh(t *testing.T) {
	for _, n := range []string{"dispatch", "sessions"} {
		if ttl := config.DefaultTTL[n]; ttl > 25*time.Second {
			t.Errorf("%s: %s, want under 30 s with the script time", n, ttl)
		}
	}
}
