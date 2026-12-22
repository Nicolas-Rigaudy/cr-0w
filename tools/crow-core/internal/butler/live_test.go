package butler

import (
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
