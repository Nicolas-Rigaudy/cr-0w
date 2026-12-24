package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"crow-core/internal/config"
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
