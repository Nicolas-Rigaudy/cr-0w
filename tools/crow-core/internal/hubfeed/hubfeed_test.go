package hubfeed

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

type sent struct{ session, label, text string }

// harness builds a feed on a temp state dir; Wednesday 10:00 is inside the default hours.
func harness(t *testing.T) (*Feed, *[]sent, *string, *time.Time) {
	t.Helper()
	dir := t.TempDir()
	now := time.Date(2026, 12, 9, 10, 0, 0, 0, time.Local)
	target := "main"
	var out []sent
	f := &Feed{StateDir: dir, Hours: DefaultHours,
		Now: func() time.Time { return now },
		Resolve: func() (string, error) {
			if target == "" {
				return "", errors.New("no_vision_target")
			}
			return target, nil
		},
		Send: func(s string, _ int, l, txt string) error { out = append(out, sent{s, l, txt}); return nil }}
	return f, &out, &target, &now
}

func appendRun(t *testing.T, dir, typ string, data map[string]any) {
	t.Helper()
	b, _ := json.Marshal(map[string]any{"ts": "2026-12-09T10:00:00", "mission": "item_1", "type": typ, "actor": "crow", "data": data})
	fh, err := os.OpenFile(filepath.Join(dir, "runs-events.jsonl"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	defer fh.Close()
	fh.Write(append(b, '\n'))
}

func writeMRs(t *testing.T, dir string, open, resolved int) {
	t.Helper()
	b, _ := json.Marshal(map[string]any{"mrs": []map[string]any{
		{"project": "lambda", "repo": "g/lambda", "ref": "!12", "title": "Fix x", "role": "AUTHOR",
			"threads_open": open, "threads_resolved": resolved},
		{"project": "lambda", "repo": "g/lambda", "ref": "!13", "title": "Other", "role": "REVIEWER",
			"threads_open": open + 5},
	}})
	if err := os.WriteFile(filepath.Join(dir, "mrs.json"), b, 0o600); err != nil {
		t.Fatal(err)
	}
}

func pass(t *testing.T, f *Feed) Report {
	t.Helper()
	r, err := f.Pass()
	if err != nil {
		t.Fatal(err)
	}
	return r
}

func TestFirstPassSetsCursorsOnly(t *testing.T) {
	f, out, _, _ := harness(t)
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": "aaaaaaaa11", "project": "cr-0w"})
	writeMRs(t, f.StateDir, 2, 0)
	if r := pass(t, f); !r.FirstPass || r.Queued != 0 || len(*out) != 0 {
		t.Fatalf("first pass sent history: %+v %v", r, *out)
	}
	if r := pass(t, f); r.Queued != 0 || len(*out) != 0 {
		t.Fatalf("second pass re-read history: %+v", r)
	}
}

func TestRunFinishedOneLabelledMessage(t *testing.T) {
	f, out, _, _ := harness(t)
	pass(t, f)
	appendRun(t, f.StateDir, "run.running", map[string]any{"run_id": "bbbbbbbb22", "project": "cr-0w"})
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": "bbbbbbbb22", "project": "cr-0w", "label": "scratch"})
	pass(t, f)
	if len(*out) != 1 {
		t.Fatalf("want 1 message, got %v", *out)
	}
	m := (*out)[0]
	if m.session != "main" || m.label != "crow-core:run-finished" ||
		!strings.Contains(m.text, "cr-0w: scratch finished done") || !strings.Contains(m.text, "crow runs report bbbbbbbb") {
		t.Fatalf("message: %+v", m)
	}
	pass(t, f)
	if len(*out) != 1 {
		t.Fatalf("event sent twice: %v", *out)
	}
}

func TestEventMapping(t *testing.T) {
	for typ, kind := range map[string]string{"run.failed": RunFinished, "run.budget": RunFinished, "run.stopped": RunFinished,
		"run.limit": Limit, "run.signal": Signal, "run.stalled": Stall} {
		e, ok := fromRun(runEvent{Type: typ, Data: map[string]any{"run_id": "r1", "index": 0.0, "text": "need a\nchoice", "level": "question"}})
		if !ok || e.Kind != kind {
			t.Errorf("%s -> %+v %v", typ, e, ok)
		}
	}
	for _, typ := range []string{"run.running", "run.stuck", "run.limit_policy", "run.committed", "run.commit_skipped"} {
		if _, ok := fromRun(runEvent{Type: typ, Data: map[string]any{"run_id": "r1"}}); ok {
			t.Errorf("%s should not reach the hub", typ)
		}
	}
	e, _ := fromRun(runEvent{Type: "run.signal", Data: map[string]any{"run_id": "r1", "level": "question", "text": "need a\nchoice"}})
	if !strings.Contains(e.Text, "raised question: need a choice") {
		t.Errorf("signal text: %s", e.Text)
	}
}

func TestReviewOnOwnMR(t *testing.T) {
	f, out, _, _ := harness(t)
	writeMRs(t, f.StateDir, 1, 0)
	pass(t, f) // baseline
	writeMRs(t, f.StateDir, 2, 1)
	pass(t, f)
	if len(*out) != 1 || (*out)[0].label != "crow-core:review" || !strings.Contains((*out)[0].text, "2 new review threads on your MR lambda !12") {
		t.Fatalf("review: %v", *out)
	}
	writeMRs(t, f.StateDir, 0, 3) // threads resolved, count unchanged
	pass(t, f)
	if len(*out) != 1 {
		t.Fatalf("resolving sent an event: %v", *out)
	}
}

func TestBatchAboveBurst(t *testing.T) {
	f, out, _, _ := harness(t)
	pass(t, f)
	for _, id := range []string{"r1", "r2", "r3", "r4"} {
		appendRun(t, f.StateDir, "run.failed", map[string]any{"run_id": id})
	}
	pass(t, f)
	if len(*out) != 1 || (*out)[0].label != "crow-core:batch" || !strings.HasPrefix((*out)[0].text, "4 events:") {
		t.Fatalf("batch: %v", *out)
	}
}

func TestRateLimitHoldsQueue(t *testing.T) {
	f, out, _, now := harness(t)
	f.PerHour = 1
	pass(t, f)
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": "r1"})
	pass(t, f)
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": "r2"})
	if r := pass(t, f); r.Held != "rate limit" || r.Waiting != 1 || len(*out) != 1 {
		t.Fatalf("rate: %+v %v", r, *out)
	}
	*now = now.Add(61 * time.Minute)
	if r := pass(t, f); r.Waiting != 0 || len(*out) != 2 {
		t.Fatalf("after an hour: %+v", r)
	}
}

func TestQuietHoursHoldQueue(t *testing.T) {
	f, out, _, now := harness(t)
	pass(t, f)
	*now = time.Date(2026, 12, 12, 10, 0, 0, 0, time.Local) // Saturday
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": "r1"})
	if r := pass(t, f); r.Held != "outside work hours" || r.Waiting != 1 || len(*out) != 0 {
		t.Fatalf("weekend: %+v", r)
	}
	*now = time.Date(2026, 12, 14, 9, 0, 0, 0, time.Local) // Monday 09:00
	if r := pass(t, f); r.Waiting != 0 || len(*out) != 1 {
		t.Fatalf("monday: %+v", r)
	}
}

// Outside work hours the queue reaches a hub the owner wrote in within the last 30 minutes.
func TestOwnerActiveOutsideHours(t *testing.T) {
	f, out, _, now := harness(t)
	pass(t, f)
	*now = time.Date(2026, 12, 9, 21, 0, 0, 0, time.Local) // Wednesday evening
	var seen time.Time
	var asked string
	f.OwnerSeen = func(target string) (time.Time, error) { asked = target; return seen, nil }
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": "r1"})
	if r := pass(t, f); r.Held != "outside work hours" || len(*out) != 0 {
		t.Fatalf("owner unknown: %+v", r)
	}
	seen = now.Add(-45 * time.Minute)
	if r := pass(t, f); r.Held != "outside work hours" || len(*out) != 0 {
		t.Fatalf("owner gone 45m: %+v", r)
	}
	seen = now.Add(-10 * time.Minute)
	if r := pass(t, f); r.Waiting != 0 || len(*out) != 1 || asked != "main" {
		t.Fatalf("owner active: %+v %q", r, asked)
	}
	f.OwnerSeen = func(string) (time.Time, error) { return time.Time{}, errors.New("boom") }
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": "r2"})
	if r := pass(t, f); r.Held != "outside work hours" || r.Waiting != 1 {
		t.Fatalf("lookup error holds: %+v", r)
	}
}

// AC (b): the hub account is out of quota, cdx vision resolves its fallback; the event goes there.
func TestFallbackTargetAndNoTarget(t *testing.T) {
	f, out, target, _ := harness(t)
	pass(t, f)
	*target = ""
	appendRun(t, f.StateDir, "run.limit", map[string]any{"run_id": "r1"})
	if r := pass(t, f); r.Held != "no supervisor session" || r.Waiting != 1 {
		t.Fatalf("no target: %+v", r)
	}
	*target = "second"
	pass(t, f)
	if len(*out) != 1 || (*out)[0].session != "second" || (*out)[0].label != "crow-core:limit" {
		t.Fatalf("fallback: %v", *out)
	}
}

func TestSendFailureKeepsQueue(t *testing.T) {
	f, _, _, _ := harness(t)
	pass(t, f)
	f.Send = func(string, int, string, string) error { return errors.New("endpoint_unavailable") }
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": "r1"})
	if r := pass(t, f); r.Held != "send failed" || r.Waiting != 1 {
		t.Fatalf("send failure: %+v", r)
	}
}

func TestTruncatedLogRereads(t *testing.T) {
	f, out, _, _ := harness(t)
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": "old-run-with-a-long-id"})
	pass(t, f)
	os.Remove(filepath.Join(f.StateDir, "runs-events.jsonl"))
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": "r9"})
	pass(t, f)
	if len(*out) != 1 || !strings.Contains((*out)[0].text, "run r9") {
		t.Fatalf("rotated log: %v", *out)
	}
}

func TestParseHours(t *testing.T) {
	h, err := ParseHours("sat-sun 10:00-12:30")
	if err != nil || len(h.Days) != 2 || h.Start != 600 || h.End != 750 {
		t.Fatalf("%+v %v", h, err)
	}
	if h, _ := ParseHours("08:00-18:00"); len(h.Days) != 5 || h.Start != 480 {
		t.Fatalf("default days: %+v", h)
	}
	for _, bad := range []string{"19:00-09:00", "mon-xyz 09:00-10:00", "9-5"} {
		if _, err := ParseHours(bad); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
}

func appendSweep(t *testing.T, dir, key, text string) {
	t.Helper()
	b, _ := json.Marshal(map[string]any{"key": key, "project": "cr-0w", "text": text, "at": "2026-12-09T10:00:00"})
	fh, err := os.OpenFile(filepath.Join(dir, "sweep-findings.jsonl"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	defer fh.Close()
	fh.Write(append(b, '\n'))
}

func TestChildEventOneLabelledMessage(t *testing.T) {
	f, out, _, _ := harness(t)
	pass(t, f) // first pass sets the cursors
	b, _ := json.Marshal(map[string]any{"key": "k1:waiting:t", "project": "demo", "child": "k1", "state": "waiting",
		"text": "child k1 waiting: permission; task: Build item_001", "at": "2026-12-09T10:00:00"})
	if err := os.WriteFile(filepath.Join(f.StateDir, "child-events.jsonl"), append(b, '\n'), 0o600); err != nil {
		t.Fatal(err)
	}
	pass(t, f)
	pass(t, f)
	if len(*out) != 1 {
		t.Fatalf("want 1 message, got %v", *out)
	}
	m := (*out)[0]
	if m.label != "crow-core:child" || !strings.HasPrefix(m.text, "child k1 waiting") || !strings.HasSuffix(m.text, ChildTriage) {
		t.Fatalf("message: %+v", m)
	}
}

// item_530: a child event never goes into the session it describes. It waits for the supervisor.
func TestChildEventNeverGoesToItsOwnSession(t *testing.T) {
	f, out, _, _ := harness(t)
	a := &fakeAgent{state: AgentDown}
	f.Agent = a
	pass(t, f)
	appendChild(t, f.StateDir, "main:idle", "child on main", "main", 100) // main is the vision target, its launch unknown
	appendChild(t, f.StateDir, "spare:idle", "child on spare", "spare", 200)
	r := pass(t, f)
	if len(*out) != 1 || !strings.HasPrefix((*out)[0].text, "child on spare") || r.Waiting != 1 {
		t.Fatalf("want only the other session's event: %v, report %+v", *out, r)
	}
	if r = pass(t, f); len(*out) != 1 || r.Held != "child events wait for the supervisor" {
		t.Fatalf("held: %v, report %+v", *out, r)
	}
	a.state = AgentUp
	pass(t, f)
	pass(t, f)
	if len(a.took) != 1 || !strings.HasPrefix(a.took[0].text, "child on main") || len(*out) != 1 {
		t.Fatalf("supervisor took %v, vision %v", a.took, *out)
	}
}

func appendChild(t *testing.T, dir, key, text, account string, pid int) {
	t.Helper()
	b, _ := json.Marshal(map[string]any{"key": key, "text": text, "at": text, "account": account, "launch_pid": pid})
	fh, err := os.OpenFile(filepath.Join(dir, "child-events.jsonl"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	defer fh.Close()
	fh.Write(append(b, '\n'))
}

// item_530: with the hub launch known, only that launch's own event waits. Another session on the
// vision account is announced, and the message names the hub launch.
func TestOnlyTheHubLaunchIsExcluded(t *testing.T) {
	f, out, _, _ := harness(t)
	f.HubPid = func(string) int { return 100 }
	var pids []int
	send := f.Send
	f.Send = func(s string, pid int, l, txt string) error { pids = append(pids, pid); return send(s, pid, l, txt) }
	pass(t, f)
	appendChild(t, f.StateDir, "a:idle", "child of the hub launch", "main", 100)
	appendChild(t, f.StateDir, "b:idle", "child beside it", "main", 101)
	r := pass(t, f)
	if len(*out) != 1 || !strings.HasPrefix((*out)[0].text, "child beside it") || r.Waiting != 1 {
		t.Fatalf("want only the other launch's event: %v, report %+v", *out, r)
	}
	if !slices.Equal(pids, []int{100}) {
		t.Fatalf("sent to pids %v", pids)
	}
	if got := CdxSendArgs("main", 100, "x"); !slices.Equal(got, []string{"send", "main", "--pid", "100", "--from", "x", "--stdin"}) {
		t.Fatalf("args %v", got)
	}
	if got := CdxSendArgs("main", 0, "x"); slices.Contains(got, "--pid") {
		t.Fatalf("args without a launch %v", got)
	}
}

// item_530: an event whose key is still queued replaces the queued text and time.
func TestQueuedEventTakesTheNewestText(t *testing.T) {
	f, out, target, _ := harness(t)
	*target = ""
	pass(t, f)
	appendChild(t, f.StateDir, "a:failed", "first failure", "spare", 200)
	pass(t, f)
	appendChild(t, f.StateDir, "a:failed", "second failure", "spare", 200)
	if r := pass(t, f); r.Waiting != 1 || r.Queued != 0 {
		t.Fatalf("one event stays queued: %+v", r)
	}
	st, _, err := f.load()
	if err != nil || len(st.Queue) != 1 || st.Queue[0].At != "second failure" {
		t.Fatalf("queue %+v, %v", st.Queue, err)
	}
	*target = "main"
	pass(t, f)
	if len(*out) != 1 || !strings.HasPrefix((*out)[0].text, "second failure") {
		t.Fatalf("sent %v", *out)
	}
}

func TestSweepFindingOneLabelledMessage(t *testing.T) {
	f, out, _, _ := harness(t)
	appendSweep(t, f.StateDir, "old", "history")
	pass(t, f)
	appendSweep(t, f.StateDir, "dead:r1", "cr-0w: run r1 died without finishing.")
	appendSweep(t, f.StateDir, "", "no key is skipped")
	pass(t, f)
	pass(t, f)
	if len(*out) != 1 {
		t.Fatalf("want 1 message, got %v", *out)
	}
	m := (*out)[0]
	if m.label != "crow-core:sweep" || !strings.HasPrefix(m.text, "cr-0w: run r1 died") || !strings.HasSuffix(m.text, Triage) {
		t.Fatalf("message: %+v", m)
	}
}

// A classed failure wakes the supervisor only when it is the one to act, or when the cause came back (item_531).
func TestClassedFailureWakesTheOneWhoActs(t *testing.T) {
	for _, c := range []struct {
		class, route string
		follow, sent bool
		has, not     string
	}{
		{"red", "supervisor", false, true, "crow-supervise repair-run --id run-1234", "follow-up"},
		{"blocked", "supervisor", true, true, "write one follow-up Logics item", "nothing to repair"},
		{"hub", "code", false, false, "", ""},
		{"red", "inbox", false, false, "", ""},
		{"hub", "code", true, true, "nothing to repair", "repair-run"},
	} {
		e, ok := fromRun(runEvent{Type: "run.stuck", Data: map[string]any{"run_id": "run-1234", "project": "app", "label": "x",
			"class": c.class, "cause": "test a fails", "route": c.route, "follow_up": c.follow}})
		if ok != c.sent {
			t.Errorf("%+v: sent %v", c, ok)
			continue
		}
		if ok && (e.Kind != RunFinished || !strings.Contains(e.Text, c.has) || strings.Contains(e.Text, c.not)) {
			t.Errorf("%+v: got %+v", c, e)
		}
	}
	e, ok := fromRun(runEvent{Type: "run.limit_held", Data: map[string]any{"run_id": "r1", "reason": "not requeued: no account free"}})
	if !ok || e.Kind != Limit || !strings.Contains(e.Text, "not requeued") {
		t.Errorf("held limit: %+v %v", e, ok)
	}
	if e, ok := fromRun(runEvent{Type: "run.limit", Data: map[string]any{"run_id": "r1", "class": "limit", "route": "code"}}); !ok || e.Key != "limit:r1" {
		t.Errorf("limit: %+v %v", e, ok)
	}
}
