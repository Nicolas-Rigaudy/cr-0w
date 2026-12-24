package api

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crow-core/internal/queue"
	"crow-core/internal/queuelog"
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

// item_555: Dismiss on a failed daily start keeps it in the queue.
func TestQueueDismissDaily(t *testing.T) {
	s, _, log := liveServer(t, nil)
	s.o.StateDir = filepath.Join(t.TempDir(), "local", "state")
	st := queue.NewStore(s.o.StateDir)
	now := time.Now()
	e, err := st.Add(queue.New{Project: "demo", Prompt: "daily checks", When: queue.Daily, At: "09:00"}, now)
	if err != nil {
		t.Fatal(err)
	}
	path := "/api/queue/dismiss?id=" + e.ID
	if w := do(t, s, post(path, "")); w.Code != 409 {
		t.Errorf("not failed %d %s", w.Code, w.Body)
	}
	refuse := func(queue.Entry, string, string) (string, error) { return "", queue.ErrFinal }
	if _, err := queue.Tick(st, now.AddDate(0, 0, 1), "/h", refuse); err != nil {
		t.Fatal(err)
	}
	if l := launchQueue(s.o.StateDir); len(l) != 1 || !l[0].Failed {
		t.Fatalf("before %+v", l)
	}
	if w := do(t, s, post(path, "")); w.Code != 200 {
		t.Fatalf("dismiss %d %s", w.Code, w.Body)
	}
	if ls, _ := st.List(); len(ls) != 1 || ls[0].ID != e.ID || ls[0].Failed != "" {
		t.Errorf("queue %+v", ls)
	}
	if l := launchQueue(s.o.StateDir); len(l) != 0 {
		t.Errorf("still on the Desk %+v", l)
	}
	if l := logLines(t, log); len(l) != 1 || l[0].Action != "queue_dismiss" {
		t.Errorf("log %+v", l)
	}
}

// The report of a window (item_532): figures from the log, and the mark of an opened report.
func TestQueueReportAPI(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	s.o.StateDir = t.TempDir()
	now := s.o.Now()
	st, cost := queuelog.NewStore(s.o.StateDir, ""), 2.0
	ts := now.Add(-time.Hour).Format(time.RFC3339)
	if _, err := st.Collect(queuelog.Inputs{Runs: []queuelog.Run{{ID: "r", Project: "demo", Kind: "build", Started: ts, Ended: ts, Status: "done", CostUSD: &cost}}}, now); err != nil {
		t.Fatal(err)
	}
	w := do(t, s, call{path: "/api/queue/report?since=2h"})
	var f queuelog.Figures
	if err := json.Unmarshal(w.Body.Bytes(), &f); err != nil || w.Code != 200 || len(f.Projects) != 1 || len(f.Kinds) != 1 || f.Kinds[0].CostUSD != 2 {
		t.Fatalf("report %d %s", w.Code, w.Body)
	}
	if w := do(t, s, call{path: "/api/queue/report?since=soon"}); w.Code != 400 {
		t.Errorf("bad since: %d", w.Code)
	}
	if w := do(t, s, post("/api/queue/report/opened", `{"until":"`+ts+`"}`)); w.Code != 200 {
		t.Errorf("opened: %d %s", w.Code, w.Body)
	}
	if b, err := os.ReadFile(st.State); err != nil || !strings.Contains(string(b), "opened") {
		t.Errorf("state: %s %v", b, err)
	}
}

// The preview answers for each choice of the Start card (item_443) and queues nothing.
func TestQueuePreviewWhen(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	s.o.StateDir = filepath.Join(t.TempDir(), "local", "state")
	for q, code := range map[string]int{
		"when=now": 200, "when=next&account=main": 200, "when=tonight": 200, "when=daily&at=09:00": 200,
		"when=daily": 400, "when=later": 400, "when=next&account=locked": 400,
	} {
		w := do(t, s, call{path: "/api/queue/preview?project=demo&" + q})
		if w.Code != code {
			t.Errorf("%s: %d %s", q, w.Code, w.Body)
		}
		if strings.Contains(q, "at=") && !strings.Contains(w.Body.String(), "T09:00:00") {
			t.Errorf("%s: %s", q, w.Body)
		}
	}
	if es, err := queue.NewStore(s.o.StateDir).List(); err != nil || len(es) != 0 {
		t.Errorf("queued %v %v", es, err)
	}
}

// Only the due manual runs go before a new manual start.
func TestQueuePreviewAhead(t *testing.T) {
	now := time.Date(2026, 12, 24, 12, 0, 0, 0, time.UTC)
	got := aheadOf([]queue.Entry{
		{ID: "due", Type: queue.TypeStart, By: queue.Manual, When: queue.Next, Title: "a"},
		{ID: "refused", Type: queue.TypeLaunch, By: queue.Manual, Kind: "run"},
		{ID: "session", Type: queue.TypeLaunch, By: queue.Manual, Kind: "session"},
		{ID: "auto", Type: queue.TypeStart, By: queue.Auto, When: queue.Next},
		{ID: "failed", Type: queue.TypeLaunch, By: queue.Manual, Kind: "run", Failed: "x"},
		{ID: "tonight", Type: queue.TypeStart, By: queue.Manual, When: queue.Tonight, NotBefore: now.Add(time.Hour).Format(time.RFC3339)},
		{ID: "job", Type: queue.TypeJob, By: queue.Manual},
	}, now)
	if len(got) != 2 || got[0].ID != "due" || got[1].ID != "refused" {
		t.Errorf("ahead = %+v", got)
	}
}

func TestQueuePreviewNeedsAStateDir(t *testing.T) {
	s, _, _ := liveServer(t, nil)
	s.o.StateDir = ""
	if w := do(t, s, call{path: "/api/queue/preview?project=demo&when=now"}); w.Code != 503 {
		t.Errorf("%d %s", w.Code, w.Body)
	}
}
