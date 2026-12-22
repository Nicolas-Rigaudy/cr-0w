package hubfeed

import (
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeAgent is an in-process supervisor with a settable status.
type fakeAgent struct {
	state AgentState
	took  []sent
}

func (a *fakeAgent) Status() AgentState { return a.state }
func (a *fakeAgent) Take(label, text string) error {
	a.took = append(a.took, sent{"supervisor", label, text})
	return nil
}

func finishedRun(t *testing.T, f *Feed, id string) {
	t.Helper()
	appendRun(t, f.StateDir, "run.done", map[string]any{"run_id": id, "project": "scratch", "label": "scratch"})
}

// AC1: no hub session open, the supervisor up: a finished run is one event in the supervisor.
func TestSupervisorTakesEventWithoutHub(t *testing.T) {
	f, out, target, _ := harness(t)
	*target = ""
	a := &fakeAgent{state: AgentUp}
	f.Agent = a
	pass(t, f)
	finishedRun(t, f, "cccccccc33")
	if r := pass(t, f); r.Target != "supervisor" {
		t.Fatalf("report: %+v", r)
	}
	pass(t, f)
	if len(a.took) != 1 || len(*out) != 0 {
		t.Fatalf("want one event in the supervisor: took %v, vision %v", a.took, *out)
	}
	if a.took[0].label != "crow-core:run-finished" || !strings.Contains(a.took[0].text, "scratch finished done") {
		t.Fatalf("event: %+v", a.took[0])
	}
}

// AC2: the supervisor down, a vision target set: the event goes to vision once.
func TestSupervisorDownFallsBackToVision(t *testing.T) {
	f, out, _, _ := harness(t)
	a := &fakeAgent{state: AgentDown}
	f.Agent = a
	pass(t, f)
	finishedRun(t, f, "dddddddd44")
	pass(t, f)
	a.state = AgentUp
	pass(t, f)
	if len(*out) != 1 || len(a.took) != 0 {
		t.Fatalf("want one vision message: vision %v, took %v", *out, a.took)
	}
	if (*out)[0].session != "main" || (*out)[0].label != "crow-core:run-finished" {
		t.Fatalf("message: %+v", (*out)[0])
	}
}

// AC3: neither up: the event waits, then reaches the supervisor once when it starts.
func TestEventWaitsForSupervisorStart(t *testing.T) {
	f, out, target, _ := harness(t)
	*target = ""
	a := &fakeAgent{state: AgentDown}
	f.Agent = a
	pass(t, f)
	finishedRun(t, f, "eeeeeeee55")
	if r := pass(t, f); r.Waiting != 1 || r.Held != "no supervisor session" {
		t.Fatalf("report: %+v", r)
	}
	a.state = AgentStarting
	*target = "main" // a vision target while the supervisor starts does not take the event
	if r := pass(t, f); r.Waiting != 1 || r.Held != "supervisor starting" || len(*out) != 0 {
		t.Fatalf("report: %+v vision %v", r, *out)
	}
	a.state = AgentUp
	pass(t, f)
	pass(t, f)
	if len(a.took) != 1 || len(*out) != 0 {
		t.Fatalf("want one event after start: took %v, vision %v", a.took, *out)
	}
}

// A CLI pass yields to a serve pass that has a supervisor: one consumer per event.
func TestStandalonePassYieldsToServe(t *testing.T) {
	f, out, _, now := harness(t)
	a := &fakeAgent{state: AgentStarting}
	f.Agent = a
	pass(t, f)
	finishedRun(t, f, "ffffffff66")
	cli := *f
	cli.Agent, cli.Standalone = nil, true
	if r := pass(t, &cli); r.Held != "crow-core serve delivers the events" || len(*out) != 0 {
		t.Fatalf("cli pass delivered: %+v %v", r, *out)
	}
	*now = now.Add(CoreFresh + time.Minute) // serve is gone: the CLI pass delivers
	pass(t, &cli)
	if len(*out) != 1 {
		t.Fatalf("want the CLI fallback once serve is gone: %v", *out)
	}
}

// Concurrent passes share one queue: each event goes out once.
func TestConcurrentPassesSendOnce(t *testing.T) {
	f, _, _, _ := harness(t)
	var mu sync.Mutex
	n := 0
	f.Send = func(s string, _ int, l, txt string) error { mu.Lock(); n++; mu.Unlock(); return nil }
	pass(t, f)
	finishedRun(t, f, "gggggggg77")
	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() { defer wg.Done(); f.Pass() }()
	}
	wg.Wait()
	if n != 1 {
		t.Fatalf("want one send, got %d", n)
	}
}
