package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crow-core/internal/butler"
	"crow-core/internal/config"
	"crow-core/internal/ops"
)

func TestButlerTimesAreLogged(t *testing.T) {
	p := filepath.Join(t.TempDir(), "times.jsonl")
	rec := butlerTimes(p, "opus", "medium")
	one := butler.Timing{TS: "2026-12-22T15:00:00Z", Conv: "main", Seq: 4, End: "answered", FirstMS: 2100, FullMS: 8400, HandMS: 5000, Tools: 1}
	rec(one)
	rec(butler.Timing{Conv: "main", Seq: 6, End: "stopped"})
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimSpace(string(b)), "\n")
	var got map[string]any
	if len(lines) != 2 || json.Unmarshal([]byte(lines[0]), &got) != nil {
		t.Fatalf("log %s", b)
	}
	if got["first_ms"] != 2100.0 || got["full_ms"] != 8400.0 || got["model"] != "opus" || got["effort"] != "medium" || got["seq"] != 4.0 {
		t.Errorf("line %v", got)
	}
	if l := timingLine(one); l != "butler main #4 answered: first line 2.1s, full answer 8.4s, 1 calls, handed over 5.0s" {
		t.Error(l)
	}
}

func TestButlerTimesRotate(t *testing.T) {
	p := filepath.Join(t.TempDir(), "times.jsonl")
	if err := os.WriteFile(p, make([]byte, ops.DefaultMaxBytes), 0o600); err != nil {
		t.Fatal(err)
	}
	butlerTimes(p, "opus", "")(butler.Timing{Conv: "main", Seq: 6, End: "answered"})
	b, _ := os.ReadFile(p)
	old, err := os.Stat(p + ".1")
	if err != nil || old.Size() != ops.DefaultMaxBytes || strings.Count(string(b), "\n") != 1 || b[0] != '{' {
		t.Errorf("full log not moved aside: %v, new file %d bytes", err, len(b))
	}
}

// TestButlerLaunchTimesAndEffort runs the manager core builds against a stand-in claude: the effort
// reaches its command line, the live state reaches its input, and the times land in the log file.
func TestButlerLaunchTimesAndEffort(t *testing.T) {
	home, profiles := t.TempDir(), t.TempDir()
	profile := filepath.Join(profiles, "a1", "claude-home")
	if err := os.MkdirAll(profile, 0o700); err != nil {
		t.Fatal(err)
	}
	claude := filepath.Join(t.TempDir(), "claude")
	script := `#!/bin/sh
echo "$@" > "$HOME/args"
echo '{"type":"system","subtype":"init","session_id":"S","permissionMode":"bypassPermissions","tools":[]}'
while read -r line; do
  case "$line" in *'"type":"user"'*) ;; *) continue;; esac
  echo "$line" >> "$HOME/in"
  echo '{"type":"assistant","message":{"content":[{"type":"text","text":"Two runs."}]}}'
  echo '{"type":"result","subtype":"success","session_id":"S"}'
done
`
	if err := os.WriteFile(claude, []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("CROW_CLAUDE", claude)
	t.Setenv("CROW_CDX_PROFILES", profiles)
	m, err := butlerManager(config.Config{Home: home, Engine: home, Butler: config.Butler{Effort: "medium"}}, filepath.Join(home, "actions.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	defer m.Close()
	m.SetLive(func() string { return "[live state from core]" })
	if err := m.SetAccount("main", "a1"); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Say("main", "what runs?", "nest", ""); err != nil {
		t.Fatal(err)
	}
	times := filepath.Join(home, "local", "state", "butler", "times.jsonl")
	var line []byte
	for end := time.Now().Add(5 * time.Second); len(line) == 0 && time.Now().Before(end); time.Sleep(10 * time.Millisecond) {
		line, _ = os.ReadFile(times)
	}
	for _, want := range []string{`"end":"answered"`, `"first_ms":`, `"full_ms":`, `"effort":"medium"`, `"account":"a1"`} {
		if !strings.Contains(string(line), want) {
			t.Errorf("times.jsonl has no %s: %s", want, line)
		}
	}
	if args, _ := os.ReadFile(filepath.Join(profile, "args")); !strings.Contains(string(args), "--effort medium") {
		t.Errorf("args %s", args)
	}
	if in, _ := os.ReadFile(filepath.Join(profile, "in")); !strings.Contains(string(in), "live state from core") {
		t.Errorf("input %s", in)
	}
	if effortArgs("") != nil {
		t.Error("an empty effort must keep the account's default")
	}
}
