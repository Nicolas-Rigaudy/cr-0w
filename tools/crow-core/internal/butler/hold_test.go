package butler

import (
	"errors"
	"strings"
	"testing"
)

// item_542 AC2: no hold while a turn runs, and the turn goes on to its end.
func TestHoldWaitsForTheTurn(t *testing.T) {
	s := newSteered(t, Options{Name: "butler"})
	s.say("hold one", "nest")
	s.held()
	if s.TryHold() {
		t.Fatal("held during a turn")
	}
	if w := s.Work(); len(w) != 1 || w[0] != `butler turn on "hold one"` {
		t.Fatalf("work: %q", w)
	}
	s.touch("go")
	s.until(func(v View) bool { return !v.Busy && has(v, "crow", "re: [nest] hold one") })
	if w := s.Work(); len(w) != 0 {
		t.Fatalf("work after the turn: %q", w)
	}
	if !s.TryHold() {
		t.Fatal("not held once idle")
	}
}

func TestHoldWaitsForABackgroundCommand(t *testing.T) {
	s := newSteered(t, Options{Name: "butler"})
	s.say("bg", "nest")
	s.until(func(v View) bool { return !v.Busy && has(v, "crow", "re: [nest] bg") })
	if s.TryHold() {
		t.Fatal("held while a background command runs")
	}
	if w := s.Work(); len(w) != 1 || w[0] != "butler background commands: 1" {
		t.Fatalf("work: %q", w)
	}
	s.touch("bgdone")
	s.until(func(v View) bool { return !v.Busy && has(v, "crow", "command ended") })
	if !s.TryHold() {
		t.Fatal("not held once the command ended")
	}
}

// A message sent while core restarts starts no turn, and the next core sends it once.
func TestMessageUnderTheHoldGoesToTheNextCore(t *testing.T) {
	s := newSteered(t, Options{})
	if err := s.Resume(); err != nil {
		t.Fatal(err)
	}
	s.say("one", "nest")
	s.until(func(v View) bool { return !v.Busy && has(v, "crow", "re: [nest] one") })
	if !s.TryHold() {
		t.Fatal("not held")
	}
	s.say("two", "nest")
	if _, err := s.Say("main", "notice", "core", ""); !errors.Is(err, ErrHold) {
		t.Fatalf("a core turn is refused: %v", err)
	}
	if v, _ := s.Get("main", 0); v.Busy || !strings.Contains(s.unread(), "two") {
		t.Fatalf("busy %v unread %s", v.Busy, s.unread())
	}
	n := s.restarted()
	n.until(func(v View) bool { return !v.Busy && s.times("two") == 1 })
}

func TestReleaseSendsWhatWaited(t *testing.T) {
	s := newSteered(t, Options{})
	s.say("one", "nest")
	s.until(func(v View) bool { return !v.Busy && has(v, "crow", "re: [nest] one") })
	if !s.TryHold() {
		t.Fatal("not held")
	}
	s.say("two", "nest")
	s.Release()
	s.until(func(v View) bool { return !v.Busy && s.times("two") == 1 })
}
