package supervisor

import (
	"context"
	"sync"
	"testing"
	"time"

	"crow-core/internal/butler"
	"crow-core/internal/hubfeed"
)

type fakeAgent struct {
	mu    sync.Mutex
	st    butler.State
	said  []string
	from  []string // surface of each message
	stops int
	fail  error // Say fails: the launch broke
}

func (f *fakeAgent) Say(id, text, surface, view string) (butler.Msg, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.said = append(f.said, text)
	f.from = append(f.from, surface)
	if f.fail != nil {
		return butler.Msg{}, f.fail
	}
	f.st.Running = true
	return butler.Msg{}, nil
}

func (f *fakeAgent) State(string) (butler.State, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.st, nil
}

func (f *fakeAgent) Stop(string) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.st.Busy {
		return false, nil
	}
	f.st.Running = false
	f.stops++
	return true, nil
}

func (f *fakeAgent) set(busy bool) {
	f.mu.Lock()
	f.st.Busy = busy
	f.mu.Unlock()
}

// Wednesday 2026-12-09.
func at(h, m int) time.Time { return time.Date(2026, 12, 9, h, m, 0, 0, time.Local) }

// AC1: up in work hours, down outside unless the owner is active in Nest; a turn is never cut.
func TestStartsInHoursStopsOutsideUnlessOwnerActive(t *testing.T) {
	a := &fakeAgent{}
	now := at(10, 0)
	c := &Controller{Agent: a, Hours: hubfeed.DefaultHours, Now: func() time.Time { return now }}
	if did, _ := c.Tick(); did != "start" || len(a.said) != 1 || a.said[0] != OpenPrompt {
		t.Fatalf("in hours: %q %v", did, a.said)
	}
	if did, _ := c.Tick(); did != "" {
		t.Fatalf("running: want no action, got %q", did)
	}
	now = at(20, 0)
	a.set(true)
	if did, _ := c.Tick(); did != "" || !a.st.Running {
		t.Fatalf("a running turn is never cut: %q", did)
	}
	a.set(false)
	if did, _ := c.Tick(); did != "stop" || a.st.Running {
		t.Fatalf("outside hours: %q", did)
	}
	c.Touch(at(20, 5))
	now = at(20, 10)
	if did, _ := c.Tick(); did != "start" {
		t.Fatalf("owner active in Nest: %q", did)
	}
	now = at(20, 40)
	if did, _ := c.Tick(); did != "stop" {
		t.Fatalf("owner gone 35 min: %q", did)
	}
	sat := time.Date(2026, 12, 12, 10, 0, 0, 0, time.Local)
	now = sat
	if did, _ := c.Tick(); did != "" {
		t.Fatalf("weekend: %q", did)
	}
}

// AC5: a core restart waits for the running turn, and no new session starts meanwhile.
func TestDrainWaitsForTheTurn(t *testing.T) {
	a := &fakeAgent{}
	a.st = butler.State{Running: true, Busy: true}
	c := &Controller{Agent: a, Hours: hubfeed.DefaultHours, Now: func() time.Time { return at(10, 0) }}
	done := make(chan bool)
	go func() { done <- c.Drain(context.Background(), 5*time.Second, 10*time.Millisecond) }()
	select {
	case <-done:
		t.Fatal("drain returned while the turn runs")
	case <-time.After(80 * time.Millisecond):
	}
	a.set(false)
	if !<-done {
		t.Fatal("drain must report idle")
	}
	a.st.Running = false
	if did, _ := c.Tick(); did != "" || len(a.said) != 0 {
		t.Fatalf("held: no new session, got %q", did)
	}
	if c.Drain(context.Background(), 0, time.Millisecond) != true {
		t.Fatal("idle drains at once")
	}
	a.set(true)
	if c.Drain(context.Background(), 30*time.Millisecond, 5*time.Millisecond) {
		t.Fatal("a turn past max reports not idle")
	}
}

// A refused start backs off (2, 4, 8 ... 30 min) instead of writing to the thread every tick.
func TestFailedStartBacksOff(t *testing.T) {
	a := &fakeAgent{fail: context.DeadlineExceeded}
	now := at(10, 0)
	c := &Controller{Agent: a, Hours: hubfeed.DefaultHours, Now: func() time.Time { return now }}
	tries := func() int { a.mu.Lock(); defer a.mu.Unlock(); return len(a.said) }
	if _, err := c.Tick(); err == nil || tries() != 1 {
		t.Fatalf("first try: %v %d", err, tries())
	}
	now = at(10, 1)
	c.Tick()
	if tries() != 1 {
		t.Fatalf("retried inside the 2 min backoff: %d", tries())
	}
	now = at(10, 2)
	c.Tick()
	now = at(10, 5)
	c.Tick()
	if tries() != 2 {
		t.Fatalf("second wait is 4 min: %d tries", tries())
	}
	for i := 0; i < 10; i++ {
		c.Tick()
		now = now.Add(c.wait)
	}
	if c.wait != maxWait {
		t.Fatalf("wait caps at %v, got %v", maxWait, c.wait)
	}
	a.mu.Lock()
	a.fail = nil
	a.mu.Unlock()
	now = now.Add(maxWait)
	if did, _ := c.Tick(); did != "start" || c.wait != 0 || c.Status() == hubfeed.AgentDown {
		t.Fatalf("success resets the backoff: %q wait=%v", did, c.wait)
	}
}
