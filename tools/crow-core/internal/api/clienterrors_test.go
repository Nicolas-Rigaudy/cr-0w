package api

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// item_380: a client error from Nest lands as one JSONL line under the state dir.
func TestClientErrorAppends(t *testing.T) {
	s, _ := newServer(t)
	var touched []time.Time
	s.o.OwnerTouch = func(at time.Time) { touched = append(touched, at) }
	body := `{"kind":"render","screen":"Desk","path":"/desk","message":"lanes is undefined","stack":"at Desk (Desk.tsx:12)","build":"abc"}`
	for range 2 {
		if w := do(t, s, post("/api/client-errors", body)); w.Code != 200 {
			t.Fatalf("status %d: %s", w.Code, w.Body)
		}
	}
	raw, err := os.ReadFile(filepath.Join(s.o.StateDir, ClientErrorsName))
	if err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimSpace(string(raw)), "\n")
	if len(lines) != 2 {
		t.Fatalf("got %d lines: %s", len(lines), raw)
	}
	var ev ClientError
	if err := json.Unmarshal([]byte(lines[0]), &ev); err != nil {
		t.Fatal(err)
	}
	if ev.Kind != "render" || ev.Screen != "Desk" || ev.Message != "lanes is undefined" || ev.At != clock.UTC().Format(time.RFC3339) {
		t.Errorf("line = %+v", ev)
	}
	if len(touched) != 0 {
		t.Errorf("a client error counted as the owner acting: %v", touched)
	}
}

// Bad bodies are refused and write nothing; long fields are cut.
func TestClientErrorRefusals(t *testing.T) {
	s, _ := newServer(t)
	for _, b := range []string{``, `{"kind":"nope","message":"x"}`, `{"kind":"error","message":"  "}`, `{"kind":"error","message":"x","extra":1}`} {
		if w := do(t, s, post("/api/client-errors", b)); w.Code != 400 {
			t.Errorf("%q: status %d", b, w.Code)
		}
	}
	p := filepath.Join(s.o.StateDir, ClientErrorsName)
	if _, err := os.Stat(p); !os.IsNotExist(err) {
		t.Fatalf("log written on refusals: %v", err)
	}
	long := strings.Repeat("x", clientErrorsField+10)
	if w := do(t, s, post("/api/client-errors", `{"kind":"error","message":"`+long+`"}`)); w.Code != 200 {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	raw, _ := os.ReadFile(p)
	var ev ClientError
	if err := json.Unmarshal(raw, &ev); err != nil || len(ev.Message) != clientErrorsField {
		t.Errorf("message len %d, err %v", len(ev.Message), err)
	}
}

// A full log rotates to <name>.1: the newest error is always kept.
func TestClientErrorLogRotates(t *testing.T) {
	p := filepath.Join(t.TempDir(), ClientErrorsName)
	if err := os.WriteFile(p, []byte(strings.Repeat("x", clientErrorsMax+1)), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := appendClientError(p, ClientError{Kind: "error", Message: "newest"}); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(p)
	if !strings.Contains(string(b), "newest") || len(b) > 512 {
		t.Fatalf("log = %d bytes, want only the newest line", len(b))
	}
	if _, err := os.Stat(p + ".1"); err != nil {
		t.Fatal("old log not kept as .1")
	}
}
