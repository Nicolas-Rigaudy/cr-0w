package api

import (
	"encoding/json"
	"net/http"
	"path/filepath"
	"testing"

	"crow-core/internal/queue"
)

// The queue (item_525): add with its expected start, list in start order, cancel.
func TestQueueAPI(t *testing.T) {
	s, _, log := liveServer(t, nil)
	s.o.StateDir = filepath.Join(t.TempDir(), "local", "state")
	w := do(t, s, post("/api/queue", `{"project":"demo","ref":"item_454","when":"tonight"}`))
	if w.Code != 200 {
		t.Fatalf("add tonight %d %s", w.Code, w.Body)
	}
	var tonight queue.Entry
	if err := json.Unmarshal(w.Body.Bytes(), &tonight); err != nil || tonight.NotBefore == "" || tonight.When != "tonight" {
		t.Fatalf("add tonight: %s %v", w.Body, err)
	}
	if w := do(t, s, post("/api/queue", `{"project":"demo","prompt":"daily checks","when":"daily","at":"09:00","account":"main"}`)); w.Code != 200 {
		t.Fatalf("add daily %d %s", w.Code, w.Body)
	}
	if w := do(t, s, post("/api/queue", `{"project":"demo","ref":"item_454","when":"next"}`)); w.Code != 409 {
		t.Errorf("same item twice: %d %s", w.Code, w.Body)
	}
	if w := do(t, s, post("/api/queue", `{"project":"demo","ref":"item_9","when":"next","by":"auto"}`)); w.Code != 200 {
		t.Fatalf("add auto %d %s", w.Code, w.Body)
	}
	if w := do(t, s, post("/api/queue", `{"project":"demo","ref":"item_8","when":"now"}`)); w.Code != 200 {
		t.Fatalf("add now %d %s", w.Code, w.Body)
	}
	for _, bad := range []string{
		`{"project":"nope","ref":"item_1","when":"tonight"}`,
		`{"project":"demo","ref":"item_1","when":"tonight","account":"locked"}`,
		`{"project":"demo","ref":"item_1","when":"daily"}`,
		`{"project":"demo","ref":"item_1","when":"tonight","extra":1}`,
	} {
		if w := do(t, s, post("/api/queue", bad)); w.Code != 400 {
			t.Errorf("%s: %d %s", bad, w.Code, w.Body)
		}
	}
	w = do(t, s, call{path: "/api/queue"})
	var ls QueueList
	if err := json.Unmarshal(w.Body.Bytes(), &ls); err != nil || w.Code != 200 || len(ls.Entries) != 4 || ls.Entries[0].Ref != "item_8" || ls.Entries[3].By != "auto" || ls.Window != queue.DefaultWindow {
		t.Fatalf("list %d %s", w.Code, w.Body)
	}
	if w := do(t, s, call{method: http.MethodDelete, path: "/api/queue?id=" + tonight.ID, header: csrf}); w.Code != 200 {
		t.Fatalf("cancel %d %s", w.Code, w.Body)
	}
	if w := do(t, s, call{method: http.MethodDelete, path: "/api/queue?id=" + tonight.ID, header: csrf}); w.Code != 404 {
		t.Errorf("cancel again %d", w.Code)
	}
	if l := logLines(t, log); len(l) != 5 || l[0].Action != "queue_add" || l[4].Action != "queue_cancel" {
		t.Errorf("log %+v", l)
	}
}
