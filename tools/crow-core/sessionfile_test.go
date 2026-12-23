package main

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
)

// The session file of a live pid names its account and conversation; a dead pid's file names nothing.
func TestSessionFile(t *testing.T) {
	profiles, proc := t.TempDir(), t.TempDir()
	dir := filepath.Join(profiles, "spare", "claude-home", ".claude", "sessions")
	for _, p := range []string{dir, filepath.Join(proc, "4242"), filepath.Join(proc, "4243")} {
		if err := os.MkdirAll(p, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	for pid, body := range map[string]string{"4242": `{"sessionId":"c-1"}`, "4243": `{"pid":4243}`, "77": `{"sessionId":"dead"}`} {
		if err := os.WriteFile(filepath.Join(dir, pid+".json"), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if acct, id, ok := sessionFile(profiles, proc, "4242"); !ok || acct != "spare" || id != "c-1" {
		t.Errorf("4242: %q %q %v", acct, id, ok)
	}
	for _, pid := range []string{"4243", "77", "99", "0", "-1", "+4242", "*", "../4242", ""} {
		if _, id, ok := sessionFile(profiles, proc, pid); ok {
			t.Errorf("%q opened %q", pid, id)
		}
	}
}

// A timed-out script leaves no child behind.
func TestScriptFetchTimeoutKillsChildren(t *testing.T) {
	engine := t.TempDir()
	if err := os.MkdirAll(filepath.Join(engine, "bin"), 0o755); err != nil {
		t.Fatal(err)
	}
	pidFile := filepath.Join(engine, "child")
	body := "#!/bin/sh\nsleep 60 &\necho $! > " + pidFile + "\nwait\n"
	if err := os.WriteFile(filepath.Join(engine, "bin", "slow"), []byte(body), 0o755); err != nil {
		t.Fatal(err)
	}
	from := time.Now()
	_, err := scriptFetch(engine, script{"slow", time.Second, nil, []string{"slow"}})()
	if err == nil || !strings.Contains(err.Error(), "timed out") {
		t.Fatalf("err %v", err)
	}
	if took := time.Since(from); took > 10*time.Second {
		t.Errorf("returned after %s", took)
	}
	b, err := os.ReadFile(pidFile)
	if err != nil {
		t.Fatal(err)
	}
	child, _ := strconv.Atoi(strings.TrimSpace(string(b)))
	t.Cleanup(func() { _ = syscall.Kill(child, syscall.SIGKILL) })
	for i := 0; i < 50; i++ {
		if stat, err := os.ReadFile(filepath.Join("/proc", strconv.Itoa(child), "stat")); err != nil || strings.Contains(string(stat), ") Z ") {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Errorf("child %d still runs", child)
}
