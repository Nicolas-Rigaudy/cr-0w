package hubfeed

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func appendReport(t *testing.T, dir, key, project, text string) {
	t.Helper()
	b, _ := json.Marshal(map[string]any{"key": key, "project": project, "text": text, "at": "2026-12-09T10:00:00"})
	fh, err := os.OpenFile(filepath.Join(dir, "child-reports.jsonl"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	defer fh.Close()
	fh.Write(append(b, '\n'))
}

// item_436 AC1: a child's report goes to the supervisor only, and Notify sees it once (Butler's line).
func TestReportGoesToSupervisorAndNotifies(t *testing.T) {
	f, out, _, _ := harness(t)
	a := &fakeAgent{state: AgentUp}
	f.Agent = a
	var noted []Event
	f.Notify = func(e Event) { noted = append(noted, e) }
	pass(t, f)
	appendReport(t, f.StateDir, "r1", "cr-0w", "done: weekly drafted\nsecond line")
	pass(t, f)
	pass(t, f)
	if len(a.took) != 1 || len(*out) != 0 {
		t.Fatalf("want the report in the supervisor only: took %v, vision %v", a.took, *out)
	}
	if a.took[0].label != "crow-core:report" || !strings.HasPrefix(a.took[0].text, "Report from cr-0w: done: weekly drafted") {
		t.Fatalf("event: %+v", a.took[0])
	}
	if len(noted) != 1 || noted[0].Project != "cr-0w" {
		t.Fatalf("notify: %+v", noted)
	}
}

// item_436 AC2: the supervisor down: the report reaches the vision target, even outside work hours.
func TestReportFallsBackToVisionAnyHour(t *testing.T) {
	f, out, _, now := harness(t)
	f.Agent = &fakeAgent{state: AgentDown}
	var noted int
	f.Notify = func(Event) { noted++ }
	pass(t, f)
	*now = time.Date(2026, 12, 12, 22, 0, 0, 0, time.Local) // Saturday night
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": "r9"})
	appendReport(t, f.StateDir, "r2", "demo", "done")
	r := pass(t, f)
	if len(*out) != 1 || (*out)[0].label != "crow-core:report" || (*out)[0].session != "main" {
		t.Fatalf("want the report in vision now: %v", *out)
	}
	if r.Waiting != 1 || r.Held != "outside work hours" || noted != 1 {
		t.Fatalf("the run waits for work hours: %+v, noted %d", r, noted)
	}
}
