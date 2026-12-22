package main

import (
	"os"
	"path/filepath"
	"testing"
)

// The lines are cut down from a claude 2.1.354 session file.
func TestSessionReadTellsReadFromArrived(t *testing.T) {
	profiles := t.TempDir()
	dir := filepath.Join(profiles, "a1", "claude-home", ".claude", "projects", "-x")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	body := `{"type":"queue-operation","operation":"enqueue","content":"u-arrived"}
{"type":"user","uuid":"u-lead","message":{"role":"user","content":"one"}}
{"type":"attachment","attachment":{"type":"queued_command","source_uuid":"u-joined"}}
`
	if err := os.WriteFile(filepath.Join(dir, "S1.jsonl"), []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	got := sessionRead(profiles)("a1", "S1", []string{"u-arrived", "u-lead", "u-joined", "u-never"})
	if len(got) != 2 || !got["u-lead"] || !got["u-joined"] {
		t.Fatalf("read %v", got)
	}
	if got := sessionRead(profiles)("a1", "S2", []string{"u-lead"}); len(got) != 0 {
		t.Fatalf("another session: %v", got)
	}
}
