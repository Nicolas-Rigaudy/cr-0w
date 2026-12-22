package supervisor

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crow-core/internal/hubfeed"
)

// The controller is the feed's in-process consumer (item_413).
var _ hubfeed.Agent = (*Controller)(nil)

func TestStatusFollowsTheSession(t *testing.T) {
	a := &fakeAgent{}
	now := at(10, 0)
	c := &Controller{Agent: a, Hours: hubfeed.DefaultHours, Now: func() time.Time { return now }}
	if s := c.Status(); s != hubfeed.AgentStarting {
		t.Fatalf("wanted, not running: %v", s)
	}
	c.Tick()
	if s := c.Status(); s != hubfeed.AgentUp {
		t.Fatalf("running: %v", s)
	}
	c.Hold(true)
	if s := c.Status(); s != hubfeed.AgentStarting {
		t.Fatalf("a core restart waits: the queue waits too: %v", s)
	}
	c.Hold(false)
	now = at(22, 0)
	if s := c.Status(); s != hubfeed.AgentDown {
		t.Fatalf("not wanted: %v", s)
	}
	now = at(10, 0)
	c.Tick()
	a.mu.Lock()
	a.st.Running, a.fail = false, errors.New("claude missing")
	a.mu.Unlock()
	c.Tick()
	if s := c.Status(); s != hubfeed.AgentDown {
		t.Fatalf("a failed start hands events to vision: %v", s)
	}
	if f := c.Failure(); !strings.Contains(f, "claude missing") {
		t.Fatalf("failure %q", f)
	}
}

func TestTakeLabelsTheMessage(t *testing.T) {
	a := &fakeAgent{}
	c := &Controller{Agent: a}
	if err := c.Take("crow-core:stall", "run r1 stalled"); err != nil {
		t.Fatal(err)
	}
	if a.said[0] != "run r1 stalled" || a.from[0] != "crow-core:stall" {
		t.Fatalf("message: %v %v", a.said, a.from)
	}
}

func TestRunCallsStartedAfterAStart(t *testing.T) {
	a := &fakeAgent{}
	ctx, cancel := context.WithCancel(context.Background())
	calls := make(chan struct{}, 4)
	c := &Controller{Agent: a, Hours: hubfeed.DefaultHours, Now: func() time.Time { return at(10, 0) },
		Started: func() { calls <- struct{}{}; cancel() }}
	c.Run(ctx, time.Hour, func(string, ...any) {})
	if len(calls) != 1 {
		t.Fatalf("Started calls: %d", len(calls))
	}
}

// AC1 and AC3 end to end: a finished run waits while the supervisor is down, then reaches it once.
func TestFeedDeliversToTheSupervisorOnce(t *testing.T) {
	dir := t.TempDir()
	a := &fakeAgent{}
	now := at(22, 0)
	clock := func() time.Time { return now }
	c := &Controller{Agent: a, Hours: hubfeed.DefaultHours, Now: clock}
	var vision []string
	f := hubfeed.Feed{StateDir: dir, Hours: hubfeed.DefaultHours, Now: clock, Agent: c,
		Resolve: func() (string, error) { return "", errors.New("no_vision_target") },
		Send:    func(s string, _ int, l, txt string) error { vision = append(vision, l); return nil }}
	feed := func() hubfeed.Report {
		r, err := f.Pass()
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	feed()
	b, _ := json.Marshal(map[string]any{"ts": "2026-12-09T22:00:00", "type": "run.done",
		"data": map[string]any{"run_id": "hhhhhhhh88", "project": "scratch", "label": "scratch"}})
	if err := os.WriteFile(filepath.Join(dir, "runs-events.jsonl"), append(b, '\n'), 0o600); err != nil {
		t.Fatal(err)
	}
	if r := feed(); r.Waiting != 1 {
		t.Fatalf("neither up: the event waits: %+v", r)
	}
	c.Touch(at(22, 1)) // the owner opens Nest: the supervisor is wanted
	now = at(22, 2)
	c.Tick()
	feed()
	feed()
	var events []string
	for i, s := range a.from {
		if s == "crow-core:run-finished" {
			events = append(events, a.said[i])
		}
	}
	if len(events) != 1 || !strings.Contains(events[0], "scratch finished done") || len(vision) != 0 {
		t.Fatalf("want one event in the supervisor: %v vision %v", events, vision)
	}
}
