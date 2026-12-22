package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/internal/butler"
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
