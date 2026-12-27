package api

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/internal/queue"
)

func batchOf(t *testing.T, s *Server, c call) Batch {
	t.Helper()
	w := do(t, s, c)
	var b Batch
	if err := json.Unmarshal(w.Body.Bytes(), &b); w.Code != 200 || err != nil {
		t.Fatalf("%s: %d %s", c.path, w.Code, w.Body)
	}
	return b
}

// The AFK batch over HTTP (item_297): create, edit, reorder, remove, start.
func TestBatchAPI(t *testing.T) {
	s, _, log := liveServer(t, nil)
	s.o.StateDir = filepath.Join(t.TempDir(), "local", "state")
	if b := batchOf(t, s, call{path: "/api/queue/batch"}); b.Entries == nil || len(b.Entries) != 0 || b.StartAt != "" {
		t.Fatalf("empty batch %+v", b)
	}
	req := func(method, path, body string) call {
		c := post(path, body)
		c.method = method
		return c
	}
	if w := do(t, s, req("POST", "/api/queue/batch/start", `{}`)); w.Code != 409 {
		t.Errorf("start an empty batch: %d %s", w.Code, w.Body)
	}
	var ids []string
	for _, body := range []string{
		`{"project":"demo","ref":"item_1","when":"tonight"}`,
		`{"project":"demo","prompt":"tidy","when":"tonight"}`,
		`{"project":"demo","ref":"item_3","when":"tonight"}`,
	} {
		w := do(t, s, post("/api/queue", body))
		var e queue.Entry
		if err := json.Unmarshal(w.Body.Bytes(), &e); w.Code != 200 || err != nil {
			t.Fatalf("add: %d %s", w.Code, w.Body)
		}
		ids = append(ids, e.ID)
	}
	if w := do(t, s, req("PATCH", "/api/queue?id="+ids[1], `{"prompt":"tidy the docs","account":"main"}`)); w.Code != 200 || !strings.Contains(w.Body.String(), "tidy the docs") {
		t.Errorf("edit: %d %s", w.Code, w.Body)
	}
	for path, c := range map[string]struct {
		body string
		code int
	}{
		"/api/queue?id=nope":      {`{"title":"x"}`, 404},
		"/api/queue?id=" + ids[0]: {`{"prompt":"x"}`, 400},
		"/api/queue?id=" + ids[1]: {`{"account":"locked"}`, 400},
		"/api/queue?id=" + ids[2]: {`{}`, 400},
	} {
		if w := do(t, s, req("PATCH", path, c.body)); w.Code != c.code {
			t.Errorf("PATCH %s %s: %d, want %d: %s", path, c.body, w.Code, c.code, w.Body)
		}
	}
	order, _ := json.Marshal(BatchOrder{IDs: []string{ids[2], ids[0], ids[1]}})
	if b := batchOf(t, s, req("PUT", "/api/queue/batch/order", string(order))); b.Entries[0].ID != ids[2] || b.Entries[2].ID != ids[1] {
		t.Errorf("order %+v", b.Entries)
	}
	if w := do(t, s, req("DELETE", "/api/queue?id="+ids[0], "")); w.Code != 200 {
		t.Fatalf("remove: %d %s", w.Code, w.Body)
	}
	if w := do(t, s, req("PUT", "/api/queue/batch/order", string(order))); w.Code != 409 {
		t.Errorf("order with a removed entry: %d %s", w.Code, w.Body)
	}
	if w := do(t, s, req("POST", "/api/queue/batch/start", `{"at":"9h"}`)); w.Code != 400 {
		t.Errorf("bad clock: %d %s", w.Code, w.Body)
	}
	if b := batchOf(t, s, req("POST", "/api/queue/batch/start", `{"at":"04:10"}`)); !strings.Contains(b.StartAt, "T04:10:00") {
		t.Errorf("start at: %+v", b)
	}
	b := batchOf(t, s, req("POST", "/api/queue/batch/start", `{}`))
	if len(b.Entries) != 2 || b.StartAt != "" || b.Entries[0].NotBefore != "" || b.Entries[1].NotBefore != "" {
		t.Errorf("start now: %+v", b)
	}
	got := map[string]int{}
	for _, ev := range logLines(t, log) {
		got[ev.Action]++
	}
	if got["queue_edit"] != 1 || got["batch_order"] != 1 || got["batch_start"] != 2 {
		t.Errorf("action log %v", got)
	}
}
