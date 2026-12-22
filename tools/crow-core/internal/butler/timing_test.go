package butler

import (
	"encoding/json"
	"sync"
	"testing"
	"time"
)

type timings struct {
	mu  sync.Mutex
	got []Timing
}

func (l *timings) add(t Timing) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.got = append(l.got, t)
}

func (l *timings) wait(t *testing.T, n int) []Timing {
	t.Helper()
	for end := time.Now().Add(5 * time.Second); ; time.Sleep(10 * time.Millisecond) {
		l.mu.Lock()
		got := append([]Timing(nil), l.got...)
		l.mu.Unlock()
		if len(got) >= n {
			return got
		}
		if time.Now().After(end) {
			t.Fatalf("want %d timings, got %+v", n, got)
		}
	}
}

// item_540 AC1: both times, from the arrival of the message, for one sent on time and one sent
// while the first was being answered.
func TestEachOwnerMessageIsTimed(t *testing.T) {
	var l timings
	g := newGated(t, 0)
	g.m.o.Timed = l.add
	g.say(0, "what runs?")
	g.drafting(1)
	g.say(3, "and the usage?")
	g.release(7, 1)
	g.drafting(2)
	g.release(12, 2)
	got := l.wait(t, 2)
	a, b := got[0], got[1]
	// The first words of turn 1 came while the clock read 0 s: 1 ms is the floor.
	if a.End != "answered" || a.FirstMS != 1 || a.FullMS != 7000 || a.Late || a.Conv != "main" || a.Surface != "nest" || a.Account != "a1" {
		t.Errorf("first message %+v", a)
	}
	if b.End != "answered" || b.FirstMS != 4000 || b.FullMS != 9000 || !b.Late || b.Seq <= a.Seq {
		t.Errorf("second message %+v", b)
	}
}

func TestAMessageMovedByALimitIsTimedOnce(t *testing.T) {
	var l timings
	g := newGated(t, 1)
	g.m.o.Timed = l.add
	g.say(0, "what runs?")
	g.drafting(1)
	g.release(5, 1) // the limit cuts it, the next account answers
	g.drafting(2)
	g.release(9, 2)
	got := l.wait(t, 1)
	time.Sleep(50 * time.Millisecond)
	if got = l.wait(t, 1); len(got) != 1 || got[0].FullMS != 9000 || got[0].Account != "a2" || got[0].End != "answered" {
		t.Fatalf("timings %+v", got)
	}
}

func TestStoppedAndCoreTurnsInTheTimes(t *testing.T) {
	var l timings
	s := newSteered(t, Options{Timed: l.add})
	s.say("run ended", "core") // a core turn is not timed
	s.until(func(v View) bool { return has(v, "crow", "run ended") && !v.Busy })
	s.say("hold this", "nest")
	s.held()
	if _, err := s.Interrupt("main"); err != nil {
		t.Fatal(err)
	}
	if got := l.wait(t, 1); len(got) != 1 || got[0].End != "stopped" || got[0].FirstMS == 0 || got[0].FullMS != 0 {
		t.Fatalf("timings %+v", got)
	}
}

func TestFailedStartIsTimed(t *testing.T) {
	var l timings
	m := New(Options{Dir: t.TempDir(), Timed: l.add})
	if _, err := m.Say("main", "hello", "nest", ""); err == nil {
		t.Fatal("want an error")
	}
	if got := l.wait(t, 1); got[0].End != "not started" {
		t.Fatalf("timings %+v", got)
	}
}

func TestHandOverIsTimedAtTheResult(t *testing.T) {
	at := time.Date(2026, 12, 22, 15, 0, 0, 0, time.UTC)
	c := &conv{}
	c.clockOn(turn{sent: &asOf{at: at}}, false)
	c.called(block{Name: "Read", ID: "t1"})
	c.called(block{Name: ToolPrefix + "dispatch_run", ID: "t2"})
	c.returned(block{ToolUseID: "t2", IsError: true}, at.Add(2*time.Second))
	c.called(block{Name: "Bash", ID: "t3", Input: json.RawMessage(`{"command":"bin/crow handoff api --task x"}`)})
	c.returned(block{ToolUseID: "t1"}, at.Add(3*time.Second))
	c.returned(block{ToolUseID: "t3"}, at.Add(4*time.Second))
	k := c.clocks[0]
	if k.tools != 3 || k.since(k.hand) != 4000 {
		t.Fatalf("tools %d, handed over after %d ms", k.tools, k.since(k.hand))
	}
	if handsOver("Bash", json.RawMessage(`{"command":"crow runs"}`)) {
		t.Error("a read counted as a hand-over")
	}
}
