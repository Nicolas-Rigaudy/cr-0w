package api

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"crow-core/contract"
	"crow-core/internal/push"
)

// pushServer is newServer with a push sender whose ntfy channel records each notice.
func pushServer(t *testing.T) (*Server, *[]string) {
	t.Helper()
	s, _ := newServer(t)
	var mu sync.Mutex
	var got []string
	ntfy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		mu.Lock()
		got = append(got, r.Header.Get("Tags")+" "+string(b)+" -> "+r.Header.Get("Click"))
		mu.Unlock()
	}))
	t.Cleanup(ntfy.Close)
	p, err := push.Open(t.TempDir(), push.Config{NtfyServer: ntfy.URL, NtfyTopic: "t", NestURL: "https://nest"})
	if err != nil {
		t.Fatal(err)
	}
	s.o.Push = p
	return s, &got
}

func TestPushRoutes(t *testing.T) {
	off, _ := newServer(t)
	if w := do(t, off, call{method: http.MethodGet, path: "/api/push"}); w.Code != http.StatusServiceUnavailable {
		t.Fatalf("push off: %d", w.Code)
	}
	s, _ := pushServer(t)
	w := do(t, s, call{method: http.MethodGet, path: "/api/push"})
	var info PushInfo
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &info) != nil || len(info.PublicKey) != 87 || !info.Ntfy {
		t.Fatalf("info %d %s", w.Code, w.Body)
	}
	sub := `{"endpoint":"https://fcm.googleapis.com/fcm/send/x","expirationTime":null,"keys":{"p256dh":"BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4","auth":"BTBZMqHH6r4Tts7J_aSIgg"},"device":"Pixel"}`
	w = do(t, s, post("/api/push/subscribe", sub))
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"devices":["Pixel"]`) {
		t.Fatalf("subscribe %d %s", w.Code, w.Body)
	}
	if w = do(t, s, post("/api/push/subscribe", `{"endpoint":"http://x","keys":{"p256dh":"a","auth":"b"}}`)); w.Code != 400 {
		t.Fatalf("bad subscription: %d", w.Code)
	}
	if w = do(t, s, post("/api/push/settings", `{"quiet":{"start":"22:00","end":"07:00"},"mute":["mission"]}`)); w.Code != 200 ||
		!strings.Contains(w.Body.String(), `"mute":["mission"]`) {
		t.Fatalf("settings %d %s", w.Code, w.Body)
	}
	if w = do(t, s, post("/api/push/settings", `{"mute":["signal"]}`)); w.Code != 400 {
		t.Fatalf("signal kind accepted: %d", w.Code)
	}
	if w = do(t, s, post("/api/push/unsubscribe", `{"endpoint":"https://fcm.googleapis.com/fcm/send/x"}`)); w.Code != 200 ||
		!strings.Contains(w.Body.String(), `"devices":[]`) {
		t.Fatalf("unsubscribe %d %s", w.Code, w.Body)
	}
}

// The first pass seeds what already waits; a new thing notifies once, with no work text.
func TestPushOnceNotifiesNewOnly(t *testing.T) {
	s, got := pushServer(t)
	ctx := context.Background()
	evs, ok := s.pushEvents()
	if !ok || len(evs) == 0 {
		t.Fatalf("events %v ok %v", evs, ok)
	}
	if n := s.pushOnce(ctx); n != 0 || len(*got) != 0 {
		t.Fatalf("seed pass sent %d", n)
	}
	if n := s.pushOnce(ctx); n != 0 {
		t.Fatalf("second pass sent %d", n)
	}
	// Forget one ref: it is new to the watcher now.
	delete(s.push.seen, evs[0].Ref)
	if n := s.pushOnce(ctx); n != 1 || len(*got) != 1 {
		t.Fatalf("sent %d, notices %v", n, *got)
	}
	items, _ := s.o.Env.Inbox(false)
	for _, it := range items {
		if it.Ask != "" && strings.Contains((*got)[0], it.Ask) {
			t.Fatalf("work text in notice %q", (*got)[0])
		}
	}
	if !strings.Contains((*got)[0], " -> https://nest/") {
		t.Fatalf("no tap link: %q", (*got)[0])
	}
}

func TestInboxEventKinds(t *testing.T) {
	q := contract.InboxItem{ID: "m/q1", Kind: "research", Type: "question", Project: "cr-0w", State: "open", Ask: "secret work text", Blocking: true}
	ev, ok := inboxEvent(q)
	if !ok || ev.Kind != push.KindAsk || ev.URL != "/inbox?item=m%2Fq1" || !ev.Urgent || strings.Contains(ev.Title, "secret") {
		t.Fatalf("question %+v", ev)
	}
	gate := contract.InboxItem{ID: "m/v1", Kind: "build", Type: "review", Project: "lambda", State: "open"}
	if ev, _ := inboxEvent(gate); ev.Kind != push.KindApproval || ev.Title != "Approval waits: lambda" {
		t.Fatalf("gate %+v", ev)
	}
	for _, it := range []contract.InboxItem{
		{ID: "s", Kind: "signal", Type: "question", State: "open"},
		{ID: "f", Kind: "build", Type: "fyi", State: "open"},
		{ID: "a", Kind: "build", Type: "question", State: "answered"},
	} {
		if _, ok := inboxEvent(it); ok {
			t.Errorf("%s notifies", it.ID)
		}
	}
}

// AC2: a work approval prompt notifies as an approval; the notice opens the session.
func TestPromptEvent(t *testing.T) {
	a := map[string]any{"pid": "4242", "project": "lambda", "prompt": map[string]any{"id": "p1", "tool": "Bash", "detail": "git push", "work_approval": "push"}}
	ev, ok := promptEvent(a)
	if !ok || ev.Kind != push.KindApproval || ev.URL != "/desk/4242" || ev.Ref != "prompt:4242:p1" || strings.Contains(ev.Title, "git push") {
		t.Fatalf("prompt %+v", ev)
	}
	delete(a["prompt"].(map[string]any), "work_approval")
	if ev, _ := promptEvent(a); ev.Kind != push.KindPrompt {
		t.Fatalf("plain prompt %+v", ev)
	}
	if _, ok := promptEvent(map[string]any{"pid": "1"}); ok {
		t.Fatal("no prompt notifies")
	}
}
