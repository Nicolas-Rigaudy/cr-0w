package butler

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The owner's message ends away mode: the report comes right after it, before the reply. A core turn does not.
func TestOwnerMessageGetsTheAwayReportFirst(t *testing.T) {
	calls := 0
	s := newSteered(t, Options{OwnerBack: func() string {
		calls++
		if calls > 1 {
			return ""
		}
		return "Away mode ended."
	}})
	s.say("a run failed", "core")
	s.until(func(v View) bool { return !v.Busy && len(crow(v)) == 1 })
	if calls != 0 {
		t.Fatal("a core turn ended away mode")
	}
	s.say("hello", "nest")
	v := s.until(func(v View) bool { return !v.Busy && len(crow(v)) == 2 })
	you, report, reply := -1, -1, -1
	for i, m := range v.Messages {
		switch {
		case m.Role == "you" && m.Text == "hello":
			you = i
		case m.Text == "Away mode ended.":
			report = i
		case m.Role == "crow":
			reply = i
		}
	}
	if you < 0 || report != you+1 || reply < report {
		t.Fatalf("order you %d, report %d, reply %d: %+v", you, report, reply, v.Messages)
	}
	if got := strings.Join(s.got(), "\n"); !strings.Contains(got, "Away mode ended.") {
		t.Fatalf("claude did not read the report: %q", got)
	}
}

// A turn claude opens on a finished background command is marked: the turn file still says owner.
func TestABackgroundTurnIsMarkedUntilTheNextMessage(t *testing.T) {
	s := newSteered(t, Options{})
	mark := filepath.Join(s.o.Dir, "main", autoTurn)
	s.say("bg", "nest")
	s.until(func(v View) bool { return !v.Busy && len(crow(v)) == 1 })
	if _, err := os.Stat(mark); err == nil {
		t.Fatal("the owner's turn is marked")
	}
	s.touch("bgdone")
	s.until(func(v View) bool { return has(v, "crow", "command ended") && !v.Busy })
	if _, err := os.Stat(mark); err != nil {
		t.Fatal("the background turn is not marked")
	}
	s.say("next", "nest")
	s.until(func(v View) bool { return !v.Busy && has(v, "crow", "next") })
	if _, err := os.Stat(mark); err == nil {
		t.Fatal("the mark stays on the owner's next turn")
	}
}
