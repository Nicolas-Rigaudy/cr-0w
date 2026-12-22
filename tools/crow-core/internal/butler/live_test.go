package butler

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// TestOwnerMessagesCarryTheLiveState (item_540): claude reads the state core had as the owner sent
// each message, also when it joins a running turn; the transcript keeps the owner's words only.
func TestOwnerMessagesCarryTheLiveState(t *testing.T) {
	g := newGated(t, 0)
	n := 0
	g.m.SetLive(func() string { n++; return "[live state " + string(rune('0'+n)) + "]" })
	g.say(0, "what runs?")
	g.drafting(1)
	g.say(3, "and the usage?")
	g.release(7, 1)
	g.drafting(2)
	g.release(12, 2)
	for _, m := range g.idle(2).Messages {
		if m.Role == "you" && strings.Contains(m.Text, "live state") {
			t.Errorf("the transcript holds the live state: %q", m.Text)
		}
	}
	all := strings.Join(g.received(), "\n")
	if n != 2 || !strings.Contains(all, "[live state 1]") || !strings.Contains(all, "[live state 2]") {
		t.Errorf("read %d times, claude got %q", n, all)
	}
}

func TestStopAndCoreTurnsCarryNoLiveState(t *testing.T) {
	s := newSteered(t, Options{})
	read := false
	s.SetLive(func() string { read = true; return "x" })
	s.say("run ended", "core")
	s.until(func(v View) bool { return has(v, "crow", "run ended") && !v.Busy })
	s.say("stop.", "nest")
	if read {
		t.Error("the live state was read for a core turn or a stop order")
	}
}

func TestASlowLiveStateNeverHoldsTheMessage(t *testing.T) {
	m := New(Options{Dir: t.TempDir()})
	block := make(chan struct{})
	defer close(block)
	m.SetLive(func() string { <-block; return "late" })
	from := time.Now()
	if got := m.liveState(); got != "" || time.Since(from) > liveWait+time.Second {
		t.Errorf("got %q after %s", got, time.Since(from))
	}
}

// reading makes each live state read wait for free. begun gets one value per read.
func reading(t *testing.T, m *Manager) (begun chan struct{}, free func()) {
	t.Helper()
	begun, gate, open := make(chan struct{}, 8), make(chan struct{}), true
	free = func() {
		if open {
			open = false
			close(gate)
		}
	}
	t.Cleanup(free)
	m.SetLive(func() string { begun <- struct{}{}; <-gate; return "[live state]" })
	return begun, free
}

// sayHeld sends an owner message and returns once its live state is being read.
func sayHeld(m *Manager, begun chan struct{}, text string) (sent chan Msg) {
	sent = make(chan Msg, 1)
	go func() {
		msg, _ := m.Say("main", text, "nest", "")
		sent <- msg
	}()
	<-begun
	return sent
}

func yours(v View) []string {
	var out []string
	for _, m := range v.Messages {
		if m.Role == "you" {
			out = append(out, m.Text)
		}
	}
	return out
}

func TestSecondMessageDuringTheLiveReadKeepsItsPlace(t *testing.T) {
	s := newSteered(t, Options{})
	begun, free := reading(t, s.Manager)
	one := sayHeld(s.Manager, begun, "first")
	two := sayHeld(s.Manager, begun, "second")
	if v, _ := s.Get("main", 0); !v.Busy || v.Queued != 1 || !slices.Equal(yours(v), []string{"first", "second"}) {
		t.Errorf("during the read: %+v", v)
	}
	free()
	<-one
	<-two
	s.until(func(v View) bool { return !v.Busy && s.times("second") == 1 })
	all := strings.Join(s.got(), "\n")
	if s.times("first") != 1 || strings.Index(all, "first") > strings.Index(all, "second") {
		t.Errorf("claude got %q", s.got())
	}
}

func TestStopDuringTheLiveReadComesAfterTheMessage(t *testing.T) {
	s := newSteered(t, Options{})
	begun, free := reading(t, s.Manager)
	sent := sayHeld(s.Manager, begun, "launch the run")
	s.say("stop", "nest")
	free()
	<-sent
	v := s.until(func(v View) bool { return !v.Busy && s.times("stop") == 1 && s.times("launch the run") == 1 })
	if all := strings.Join(s.got(), "\n"); strings.Index(all, "launch the run") > strings.Index(all, "stop") {
		t.Errorf("claude got the stop first: %q", s.got())
	}
	if !slices.Equal(yours(v), []string{"launch the run", "stop"}) {
		t.Errorf("transcript %q", yours(v))
	}
}

func TestInterruptDuringTheLiveReadStopsTheMessage(t *testing.T) {
	s := newSteered(t, Options{})
	begun, free := reading(t, s.Manager)
	sent := sayHeld(s.Manager, begun, "hold launch the run")
	v, err := s.Interrupt("main")
	if err != nil || !v.Busy {
		t.Errorf("nothing to stop: %+v %v", v, err)
	}
	free()
	<-sent
	v = s.until(func(v View) bool { return !v.Busy && has(v, "note", "Stopped.") })
	if has(v, "crow", "re:") || s.times("launch") > 1 {
		t.Errorf("the message ran: %+v, claude got %q", v.Messages, s.got())
	}
}

func TestClearDuringTheLiveReadMovesTheMessage(t *testing.T) {
	s := newSteered(t, Options{})
	begun, free := reading(t, s.Manager)
	sent := sayHeld(s.Manager, begun, "launch the run")
	v, err := s.Clear("main")
	if err != nil || !slices.Equal(yours(v), []string{"launch the run"}) || v.Messages[0].Seq <= v.Cleared {
		t.Fatalf("new chat %+v %v", v, err)
	}
	free()
	if msg := <-sent; msg.Seq != v.Messages[0].Seq {
		t.Errorf("Say answers message %d, the chat shows %d", msg.Seq, v.Messages[0].Seq)
	}
	v = s.until(func(v View) bool { return !v.Busy && has(v, "crow", "re:") })
	if s.times("launch the run") != 1 || len(yours(v)) != 1 {
		t.Errorf("claude got %q, chat %q", s.got(), yours(v))
	}
}

// item_508: the message still says it was sent before the reply that ended while core read the state.
func TestReplyEndingDuringTheLiveReadKeepsTheTimingLine(t *testing.T) {
	g := newGated(t, 0)
	g.say(0, "one")
	g.drafting(1)
	begun, free := reading(t, g.m)
	g.clock.Store(5)
	sent := sayHeld(g.m, begun, "two")
	g.release(8, 1)
	wait(t, g.m, "main", func(v View) bool { return len(crow(v)) == 1 })
	free()
	<-sent
	g.release(9, 2)
	g.idle(2)
	want := `(sent 15:18:05, before your last reply finished; delivered 15:18:08. No finished reply by then. Still being written then: "Draft 1".)`
	if got := g.received(); len(got) != 2 || !strings.Contains(got[1], want) {
		t.Errorf("got %q\nwant %s", got, want)
	}
}

func TestALiveStatePanicSendsTheMessageWithoutIt(t *testing.T) {
	s := newSteered(t, Options{})
	s.SetLive(func() string { panic("bad section") })
	s.say("what runs?", "nest")
	s.until(func(v View) bool { return !v.Busy && has(v, "crow", "what runs?") })
}

// A core killed during the read left the message in unread.json: the next one sends it, once.
func TestMessageHeldAtAKillIsSentOnce(t *testing.T) {
	s := newSteered(t, Options{})
	if err := s.Resume(); err != nil {
		t.Fatal(err)
	}
	begun, _ := reading(t, s.Manager)
	sayHeld(s.Manager, begun, "launch the run")

	// What a kill leaves: the files as they are now, under a core that never closed.
	next := newSteered(t, Options{})
	if err := os.CopyFS(filepath.Join(next.o.Dir, "main"), os.DirFS(filepath.Join(s.o.Dir, "main"))); err != nil {
		t.Fatal(err)
	}
	if err := next.Resume(); err != nil {
		t.Fatal(err)
	}
	v := next.until(func(v View) bool { return !v.Busy && has(v, "crow", "launch the run") })
	if next.times("launch the run") != 1 || len(yours(v)) != 1 || next.unread() != "" {
		t.Fatalf("claude got %q, chat %q, on disk %q", next.got(), yours(v), next.unread())
	}
	next = next.restarted()
	if v, _ := next.Get("main", 0); v.Busy || next.times("launch the run") != 1 {
		t.Fatalf("sent again: %q", next.got())
	}
}

// A core that closes during the read starts no process afterwards.
func TestMessageHeldAtACloseWaitsForTheNextCore(t *testing.T) {
	s := newSteered(t, Options{})
	if err := s.Resume(); err != nil {
		t.Fatal(err)
	}
	begun, free := reading(t, s.Manager)
	sent := sayHeld(s.Manager, begun, "launch the run")
	s.Close()
	free()
	<-sent
	if v, _ := s.Get("main", 0); v.Running {
		t.Error("the closed core started a process")
	}
	next := s.restarted()
	next.until(func(v View) bool { return !v.Busy && has(v, "crow", "launch the run") })
	if s.times("launch the run") != 1 {
		t.Errorf("claude got %q", s.got())
	}
}
