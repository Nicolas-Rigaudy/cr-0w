package land

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// waitFake is an automatic landing whose file b.txt is also uncommitted in the main checkout. pass moves the clock.
func waitFake(t *testing.T) (f *fake, s *script, st Store, runs *[]Run, pass func(time.Duration)) {
	t.Helper()
	f, s, st, runs = autoFake(t, "", nil)
	at := s.d.Now()
	s.d.Now = func() time.Time { return at }
	write(t, filepath.Join(f.repo, "b.txt"), "mine\n")
	return f, s, st, runs, func(d time.Duration) { at = at.Add(d) }
}

func waiting(t *testing.T, st Store) Item {
	t.Helper()
	works, err := st.Works()
	if err != nil || len(works) != 1 || works[0].WaitUntil == "" {
		t.Fatalf("not waiting: %+v %v", works, err)
	}
	return works[0]
}

func TestDirtyMainIsTriedAgainAndLands(t *testing.T) { // AC1, AC3
	f, s, st, runs, pass := waitFake(t)
	main := f.head("main")
	rep := s.tick(st)
	if len(rep.Outcomes) != 0 || len(rep.Notes) != 2 || f.head("main") != main {
		t.Fatalf("%+v", rep)
	}
	if w := waiting(t, st); w.WaitFor != "b.txt" || w.WaitUntil != "2026-12-22T10:15:00Z" {
		t.Fatalf("%+v", w)
	}
	projects, _ := s.d.Projects()
	if m, err := st.AutoRuns(projects, *runs); err != nil || !strings.Contains(m["r1"], "not committed there: b.txt) until ") {
		t.Fatalf("%v %v", m, err)
	}
	if b, _ := os.ReadFile(filepath.Join(f.repo, "b.txt")); string(b) != "mine\n" {
		t.Fatalf("b.txt %q", b)
	}
	pass(time.Minute)
	if rep = s.tick(st); len(rep.Outcomes)+len(rep.Notes) != 0 {
		t.Fatalf("%+v", rep)
	}
	os.Remove(filepath.Join(f.repo, "b.txt"))
	if rep = s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" || f.head("main") == main {
		t.Fatalf("%+v", rep)
	}
	s.ran("review")
	s.empty(st)
}

func TestDirtyMainAsksOnceWhenTheWindowIsOver(t *testing.T) { // AC2
	f, s, st, _, pass := waitFake(t)
	s.tick(st)
	pass(15 * time.Minute)
	asks(t, f, s, st, StepMainDirty, "b.txt")
	s.ran("review")
}

func TestDirtyWaitIsASetting(t *testing.T) {
	f, s, st, _, _ := waitFake(t)
	write(t, st.Flags, `{"projects":{},"dirty_wait_minutes":0}`)
	if err := st.Set("other", true); err != nil {
		t.Fatal(err)
	}
	asks(t, f, s, st, StepMainDirty, "b.txt")
}

func TestKeepOnBranchStopsTheWait(t *testing.T) { // AC5
	f, s, st, runs, _ := waitFake(t)
	s.tick(st)
	(*runs)[0].Dismissed = true
	os.Remove(filepath.Join(f.repo, "b.txt"))
	main := f.head("main")
	if rep := s.tick(st); len(rep.Outcomes) != 0 || f.head("main") != main {
		t.Fatalf("%+v", rep)
	}
	s.empty(st)
}

// Main moved and the file got dirty under the checks: the rebase brings the files of main into the branch.
func TestWaitAfterARebaseNeedsNoSecondReview(t *testing.T) { // AC1
	f, s, st, _, _ := waitFake(t)
	os.Remove(filepath.Join(f.repo, "b.txt"))
	commit(t, f.repo, "other.txt", "x\n")
	git(t, f.repo, "push", "-q", "origin", "main")
	s.d.Check = func([]string, string) (string, error) {
		write(t, filepath.Join(f.repo, "b.txt"), "mine\n")
		return "", nil
	}
	s.tick(st)
	waiting(t, st)
	os.Remove(filepath.Join(f.repo, "b.txt"))
	s.d.Check = func([]string, string) (string, error) { return "", nil }
	if rep := s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" {
		t.Fatalf("%+v", rep)
	}
	s.ran("review")
}

func TestOtherStopsAskAtOnce(t *testing.T) { // AC4
	t.Run("conflict", func(t *testing.T) {
		f, s, st, _ := autoFake(t, "", nil)
		commit(t, f.repo, "b.txt", "main side\n")
		git(t, f.repo, "push", "-q", "origin", "main")
		asks(t, f, s, st, StepRebase, "b.txt")
	})
	t.Run("red check", func(t *testing.T) {
		f, s, st, _ := autoFake(t, "", nil)
		s.d.Check = func([]string, string) (string, error) { return "failed: pytest", errors.New("exit 1") }
		asks(t, f, s, st, StepCheck, "pytest")
	})
	t.Run("blocking review", func(t *testing.T) {
		f, s, st, _, _ := waitFake(t)
		s.d.Stage.Final = func(string) (string, error) { return blocked, nil }
		asks(t, f, s, st, StepReview, "off by one")
	})
}

func TestTapWaitsForADirtyMainAndLetsOthersPass(t *testing.T) {
	f, s, st, _, pass := waitFake(t)
	if _, err := st.Tap(f.run(), s.d.Now()); err != nil {
		t.Fatal(err)
	}
	land := func() (Outcome, error) {
		t.Helper()
		w, ok, err := st.ClaimTap("proj")
		if err != nil || !ok {
			t.Fatalf("%v %v", ok, err)
		}
		defer Finish("proj")
		o, _, _, err := st.LandTap(w, s.d)
		return o, err
	}
	if o, err := land(); !errors.Is(err, ErrDirty) || o.State != "" {
		t.Fatalf("%+v %v", o, err)
	}
	waiting(t, st)
	r := f.run()
	r.RunID, r.Branch = "r2", "run-2"
	if _, err := st.Tap(r, s.d.Now().Add(time.Minute)); err != nil {
		t.Fatal(err)
	}
	if w, _, _ := st.NextTap("proj"); w.ID != "r2" {
		t.Fatalf("next %+v", w)
	}
	if err := st.Untap("r2"); err != nil {
		t.Fatal(err)
	}
	pass(16 * time.Minute)
	if o, err := land(); err != nil || o.Step != StepMainDirty {
		t.Fatalf("%+v %v", o, err)
	}
	s.empty(st)
}

const recordDoc = "## item_1\n\n# Notes\n- One.\n\n# Executions\n| Run id |\n| --- |\n"

func TestAPushedAlongRunRecordIsNoUnpushedWork(t *testing.T) { // AC6
	for name, more := range map[string]string{"record": "", "record and a note": "\n# More\n- Two.\n"} {
		t.Run(name, func(t *testing.T) {
			f, s, st, _ := autoFake(t, "", nil)
			doc := filepath.Join("logics", "backlog", "item_1_x.md")
			if err := os.MkdirAll(filepath.Join(f.repo, "logics", "backlog"), 0o755); err != nil {
				t.Fatal(err)
			}
			commit(t, f.repo, doc, recordDoc)
			git(t, f.repo, "push", "-q", "origin", "main")
			commit(t, f.repo, doc, recordDoc+"| r0 |\n"+more)
			if more != "" {
				if rep := s.tick(st); len(rep.Outcomes) != 0 || !strings.Contains(s.state(st).PushWait, "(1)") {
					t.Fatalf("%+v at %+v", rep, s.state(st))
				}
				git(t, f.repo, "push", "-q", "origin", "main")
			}
			if rep := s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" || f.originMain() != f.head("main") {
				t.Fatalf("%+v", rep)
			}
		})
	}
}

func TestTheDirtyWindowStartsAgainAfterAPushWait(t *testing.T) {
	f, s, st, _, pass := waitFake(t)
	s.tick(st)
	waiting(t, st)
	commit(t, f.repo, "mine.txt", "not pushed yet\n")
	pass(time.Minute)
	if rep := s.tick(st); len(rep.Outcomes) != 0 || s.state(st).PushWait == "" || s.state(st).WaitUntil != "" {
		t.Fatalf("%+v at %+v", rep, s.state(st))
	}
	pass(20 * time.Minute)
	git(t, f.repo, "push", "-q", "origin", "main")
	if rep := s.tick(st); len(rep.Outcomes) != 0 {
		t.Fatalf("%+v", rep)
	}
	if w := waiting(t, st); w.PushWait != "" || w.WaitUntil != "2026-12-22T10:36:00Z" {
		t.Fatalf("%+v", w)
	}
}
