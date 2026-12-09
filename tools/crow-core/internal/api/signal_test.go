package api

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const signalFixture = `{"run_id":"abcdef1234","index":1,"level":"question","text":"Keep the  old flag?","at":"2026-12-09T12:00:00+00:00","project":"cr-0w","label":"scratch"}
not json
{"run_id":"abcdef1234","index":2,"level":"warning","text":"tests slow","at":1797000000,"project":"cr-0w","label":"scratch"}
`

func signalOpen(s *Server) map[string]string {
	out := map[string]string{}
	for _, it := range s.storeInbox() {
		if it.Source == "signal" {
			out[it.ID] = it.Type + "|" + it.Ask
		}
	}
	return out
}

// TestSignalRows: each stored run signal is an open inbox row (item_336); a question needs
// input, a warning is fyi. Hiding one drops it and survives a reread.
func TestSignalRows(t *testing.T) {
	s, _, _ := actionServer(t)
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "run-signals.jsonl"), []byte(signalFixture), 0o600); err != nil {
		t.Fatal(err)
	}
	s.o.Env.SignalsDir = dir
	s.o.ActionLog = filepath.Join(t.TempDir(), "actions.jsonl")
	if err := s.syncStore(); err != nil {
		t.Fatal(err)
	}
	rows := signalOpen(s)
	if rows["signal:abcdef1234:1"] != "needs-input|scratch: question: Keep the old flag?" ||
		rows["signal:abcdef1234:2"] != "fyi|scratch: warning: tests slow" || len(rows) != 2 {
		t.Fatalf("rows %v", rows)
	}
	if w := do(t, s, post("/api/inbox/signal:abcdef1234:1/hide", "")); w.Code != 200 {
		t.Fatalf("hide: %d %s", w.Code, w.Body)
	}
	if rows := signalOpen(s); len(rows) != 1 || rows["signal:abcdef1234:2"] == "" {
		t.Fatalf("open after hide %v", rows)
	}
	b, _ := os.ReadFile(filepath.Join(dir, "run-signals-hidden.json"))
	if !strings.Contains(string(b), `"abcdef1234:1"`) {
		t.Fatalf("hidden file %s", b)
	}
	if w := do(t, s, post("/api/inbox/signal:abcdef1234:1/hide", "")); w.Code != 409 {
		t.Fatalf("second hide: %d", w.Code)
	}
}
