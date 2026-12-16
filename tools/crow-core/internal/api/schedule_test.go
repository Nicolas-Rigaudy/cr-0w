package api

import (
	"encoding/json"
	"net/http"
	"testing"

	"crow-core/internal/schedule"
)

// Scheduled starts (item_454): create with its expected start, list, cancel.
func TestScheduleAPI(t *testing.T) {
	s, _, log := liveServer(t, nil)
	s.o.Home = t.TempDir()
	w := do(t, s, post("/api/schedule", `{"project":"demo","ref":"item_454","when":"tonight"}`))
	if w.Code != 200 {
		t.Fatalf("add tonight %d %s", w.Code, w.Body)
	}
	var tonight schedule.Start
	if err := json.Unmarshal(w.Body.Bytes(), &tonight); err != nil || tonight.Next == "" || tonight.When != "tonight" {
		t.Fatalf("add tonight: %s %v", w.Body, err)
	}
	if w := do(t, s, post("/api/schedule", `{"project":"demo","prompt":"daily checks","when":"daily","at":"09:00","account":"main"}`)); w.Code != 200 {
		t.Fatalf("add daily %d %s", w.Code, w.Body)
	}
	for _, bad := range []string{
		`{"project":"nope","ref":"item_1","when":"tonight"}`,
		`{"project":"demo","ref":"item_1","when":"tonight","account":"locked"}`,
		`{"project":"demo","ref":"item_1","when":"daily"}`,
		`{"project":"demo","ref":"item_1","when":"tonight","extra":1}`,
	} {
		if w := do(t, s, post("/api/schedule", bad)); w.Code != 400 {
			t.Errorf("%s: %d %s", bad, w.Code, w.Body)
		}
	}
	w = do(t, s, call{path: "/api/schedule"})
	var ls ScheduleList
	if err := json.Unmarshal(w.Body.Bytes(), &ls); err != nil || w.Code != 200 || len(ls.Starts) != 2 || ls.Window != schedule.DefaultWindow {
		t.Fatalf("list %d %s", w.Code, w.Body)
	}
	if w := do(t, s, call{method: http.MethodDelete, path: "/api/schedule?id=" + tonight.ID, header: csrf}); w.Code != 200 {
		t.Fatalf("cancel %d %s", w.Code, w.Body)
	}
	if w := do(t, s, call{method: http.MethodDelete, path: "/api/schedule?id=" + tonight.ID, header: csrf}); w.Code != 404 {
		t.Errorf("cancel again %d", w.Code)
	}
	if l := logLines(t, log); len(l) != 3 || l[0].Action != "schedule_add" || l[2].Action != "schedule_cancel" {
		t.Errorf("log %+v", l)
	}
}
