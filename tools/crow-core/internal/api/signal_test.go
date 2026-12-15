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

// TestSignalRows: a stored question signal is an open inbox row (item_336); a warning stays out
// of the inbox (the hub feed carries it). Hiding one drops it and survives a reread.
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
	if rows["signal:abcdef1234:1"] != "needs-input|scratch: question: Keep the old flag?" || len(rows) != 1 {
		t.Fatalf("rows %v", rows)
	}
	if w := do(t, s, post("/api/inbox/signal:abcdef1234:1/hide", "")); w.Code != 200 {
		t.Fatalf("hide: %d %s", w.Code, w.Body)
	}
	if rows := signalOpen(s); len(rows) != 0 {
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

// TestSignalClosesOnAnswer (item_457): a question signal closes when a crow ask of the same
// project naming the same item is answered after it, or when its run has ended.
func TestSignalClosesOnAnswer(t *testing.T) {
	s, _, _ := actionServer(t)
	dir := t.TempDir()
	sigs := `{"run_id":"run1","index":1,"level":"question","text":"Board pick for item_416 waits on the owner","at":"2026-12-15T15:00:00Z","project":"cr-0w","label":"autopilot-item_416_x"}
{"run_id":"run2","index":1,"level":"question","text":"Keep the old flag?","at":"2026-12-15T15:00:00Z","project":"cr-0w","label":"scratch"}
{"run_id":"run3","index":1,"level":"question","text":"Pick for item 500?","at":"2026-12-15T15:00:00Z","project":"cr-0w","label":"scratch"}
`
	if err := os.WriteFile(filepath.Join(dir, "run-signals.jsonl"), []byte(sigs), 0o600); err != nil {
		t.Fatal(err)
	}
	asks := t.TempDir()
	ask := func(id, title, answered string) {
		d := filepath.Join(asks, id)
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
		body := `{"id":"` + id + `","title":"` + title + `","question":"Which one?","options":[{"label":"A"}],"attachments":[],"project":"cr-0w","session":{},"state":"answered","created":"2026-12-15T14:00:00Z","answered":"` + answered + `","answer":{"text":"A","picks":[1]}}`
		if err := os.WriteFile(filepath.Join(d, "ask.json"), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	ask("20261215-170000-aaaaaa", "Supervisor card (item 416): pick a layout", "2026-12-15T17:38:44+01:00")
	ask("20261215-150000-bbbbbb", "Item 500 pick", "2026-12-15T14:30:00Z") // answered before the signal
	s.o.Env.SignalsDir = dir
	s.o.Env.AsksDir = asks
	if err := s.syncStore(); err != nil {
		t.Fatal(err)
	}
	rows := signalOpen(s)
	if _, ok := rows["signal:run1:1"]; ok || len(rows) != 2 {
		t.Fatalf("answered by ask still open: %v", rows)
	}
	if err := os.WriteFile(filepath.Join(dir, "run-signals-ended.json"), []byte(`{"run2":"2026-12-15T16:00:00Z"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := s.syncStore(); err != nil {
		t.Fatal(err)
	}
	if rows := signalOpen(s); len(rows) != 1 || rows["signal:run3:1"] == "" {
		t.Fatalf("ended run still open: %v", rows)
	}
}
