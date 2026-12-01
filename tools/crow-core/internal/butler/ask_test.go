package butler

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

// openAsk waits until conv has one open ask and returns it.
func openAsk(t *testing.T, m *Manager, conv string) Ask {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for {
		v, err := m.Get(conv, 0)
		if err != nil {
			t.Fatal(err)
		}
		if len(v.Asks) == 1 {
			return v.Asks[0]
		}
		if time.Now().After(deadline) {
			t.Fatalf("no open ask: %+v", v)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func lastNote(t *testing.T, m *Manager, conv string) string {
	t.Helper()
	v, _ := m.Get(conv, 0)
	if len(v.Asks) != 0 {
		t.Fatalf("ask left open: %+v", v.Asks)
	}
	return v.Messages[len(v.Messages)-1].Text
}

func TestPermissionAllowDenyTimeout(t *testing.T) {
	m := New(Options{Dir: t.TempDir(), AskWait: 300 * time.Millisecond})
	defer m.Close()
	push := json.RawMessage(`{"command":"git push origin main"}`)
	type res struct {
		allow bool
		why   string
	}
	ask := func() chan res {
		ch := make(chan res, 1)
		go func() {
			a, w, err := m.Permission(context.Background(), "main", "Bash", push)
			if err != nil {
				t.Error(err)
			}
			ch <- res{a, w}
		}()
		return ch
	}

	ch := ask()
	a := openAsk(t, m, "main")
	if a.Text != "git push origin main" || a.Tool != "Bash" {
		t.Fatalf("ask %+v", a)
	}
	if err := m.Answer("main", a.ID, true); err != nil {
		t.Fatal(err)
	}
	if r := <-ch; !r.allow {
		t.Fatalf("allow %+v", r)
	}
	if err := m.Answer("main", a.ID, true); err != ErrNoAsk {
		t.Fatalf("second tap: %v", err)
	}
	if n := lastNote(t, m, "main"); n != "Allowed: git push origin main" {
		t.Fatalf("note %q", n)
	}

	ch = ask()
	a = openAsk(t, m, "main")
	_ = m.Answer("main", a.ID, false)
	if r := <-ch; r.allow || !strings.Contains(r.why, "denied") {
		t.Fatalf("deny %+v", r)
	}
	if n := lastNote(t, m, "main"); n != "Denied: git push origin main" {
		t.Fatalf("note %q", n)
	}

	ch = ask()
	if r := <-ch; r.allow || !strings.Contains(r.why, "No answer") {
		t.Fatalf("timeout %+v", r)
	}
	if n := lastNote(t, m, "main"); !strings.HasPrefix(n, "No answer in") || !strings.HasSuffix(n, "denied: git push origin main") {
		t.Fatalf("note %q", n)
	}

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan bool)
	go func() {
		a, _, _ := m.Permission(ctx, "main", "Write", json.RawMessage(`{"file_path":"/x"}`))
		done <- a
	}()
	openAsk(t, m, "main")
	cancel()
	if <-done {
		t.Fatal("dropped ask allowed")
	}
	if n := lastNote(t, m, "main"); n != "Ask dropped (the reply ended): Write /x" {
		t.Fatalf("note %q", n)
	}
	if _, _, err := m.Permission(context.Background(), "../x", "Bash", push); err != ErrConv {
		t.Fatalf("bad conv %v", err)
	}
}

func TestAskText(t *testing.T) {
	for in, want := range map[[2]string]string{
		{"Bash", `{"command":"ls -la"}`}:                     "ls -la",
		{"Edit", `{"file_path":"/a/b.go","old_string":"x"}`}: "Edit /a/b.go",
		{"mcp__x__send", `{"to":"a"}`}:                       `mcp__x__send {"to":"a"}`,
		{"WebFetch", `{}`}:                                   "WebFetch",
		{"NotebookEdit", `{"notebook_path":"/n.ipynb"}`}:     "NotebookEdit /n.ipynb",
	} {
		if got := AskText(in[0], json.RawMessage(in[1])); got != want {
			t.Errorf("%v: %q", in, got)
		}
	}
}
