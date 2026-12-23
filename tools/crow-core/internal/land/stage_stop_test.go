package land

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

var stopNow = time.Date(2026, 12, 23, 8, 0, 0, 0, time.UTC)

func (s *script) state(st Store) Item {
	s.f.t.Helper()
	w, err := st.Works()
	if err != nil || len(w) != 1 {
		s.f.t.Fatalf("stage %+v %v, want one branch", w, err)
	}
	return w[0]
}

// Landing switched off under a run holds the branch before its next start or landing.
func TestLandOffHoldsABranchInTheStage(t *testing.T) {
	for _, c := range []struct{ offIn, final, held, runs string }{
		{"", "", stReview, ""},
		{"review", blocked, stRepair, "review"},
		{"review", "", stLand, "review"},
		{"build", blocked, stLand, "review,build"},
	} {
		t.Run(c.held+" after "+c.offIn, func(t *testing.T) {
			f := newFake(t, true)
			st := f.on("proj")
			s := newScript(f, c.final, func() { commit(t, f.wt, "fix.txt", "fixed\n") }, f.run())
			off := func() {
				if err := st.Set("proj", false); err != nil {
					t.Fatal(err)
				}
			}
			if c.offIn == "" {
				slots := s.d.Stage.Slots
				s.d.Stage.Slots = func() (int, int, error) { return 2, 2, nil }
				s.tick(st)
				s.d.Stage.Slots = slots
				off()
			}
			start := s.d.Stage.Dispatch
			s.d.Stage.Dispatch = func(project, label, kind, prompt, cwd string) error {
				if kind == c.offIn {
					off()
				}
				return start(project, label, kind, prompt, cwd)
			}
			origin := f.originMain()
			s.tick(st)
			if rep := s.tick(st); len(rep.Outcomes) != 0 || s.state(st).State != c.held || f.originMain() != origin {
				t.Fatalf("%+v at %s", rep, s.state(st).State)
			}
			s.ran(c.runs)
			s.d.Stage.Dispatch = start
			f.on("proj")
			if rep := s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" {
				t.Fatalf("switched on again: %+v", rep)
			}
		})
	}
}

func TestDropTakesAManualBranchOut(t *testing.T) {
	f := newFake(t, true)
	st := NewStore(f.home)
	if _, err := st.Add(personal(f), "run-1", stopNow); err != nil {
		t.Fatal(err)
	}
	s := newScript(f, "", nil)
	start := s.d.Stage.Dispatch
	s.d.Stage.Dispatch = func(project, label, kind, prompt, cwd string) error { // dropped under its review
		if _, err := st.Drop("proj", "run-1"); err != nil {
			t.Error(err)
		}
		return start(project, label, kind, prompt, cwd)
	}
	origin := f.originMain()
	for range 2 {
		if rep := s.tick(st); len(rep.Outcomes) != 0 || f.originMain() != origin {
			t.Fatalf("%+v", rep)
		}
	}
	s.ran("review")
	s.empty(st)
	if _, err := st.Drop("proj", "run-1"); err == nil {
		t.Error("dropped twice")
	}
	if err := st.enter(Item{ID: "r1", Project: "proj", Branch: "run-1", State: stReview}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Drop("proj", "run-1"); err == nil || !strings.Contains(err.Error(), "dismiss") {
		t.Errorf("a run dropped by hand: %v", err)
	}
}

func TestRefusedStartEndsTheEntryAndAWaitDoesNot(t *testing.T) {
	for name, c := range map[string]struct {
		err   error
		kind  string
		ticks int // ticks until it ends, 0: never
	}{
		"refused review":  {fmt.Errorf("%w: bad cwd", ErrRefused), "review", 1},
		"refused repair":  {fmt.Errorf("%w: asks for a push", ErrRefused), "build", 1},
		"no room":         {fmt.Errorf("%w: 2 runs", ErrWait), "review", 0},
		"restart waits":   {ErrHeld, "review", 0},
		"unnamed failure": {errors.New("traceback"), "review", maxRefused},
	} {
		t.Run(name, func(t *testing.T) {
			f := newFake(t, true)
			st := f.on("proj")
			s := newScript(f, blocked, nil, f.run())
			start := s.d.Stage.Dispatch
			s.d.Stage.Dispatch = func(project, label, kind, prompt, cwd string) error {
				if kind == c.kind {
					return c.err
				}
				return start(project, label, kind, prompt, cwd)
			}
			for i := 1; i <= maxRefused+3; i++ {
				rep, err := Tick(st, s.d)
				if err != nil {
					t.Fatal(err)
				}
				if i != c.ticks {
					if len(rep.Outcomes) != 0 {
						t.Fatalf("tick %d: %+v", i, rep)
					}
					continue
				}
				if len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "needs" || !strings.Contains(rep.Outcomes[0].Reason, c.err.Error()) {
					t.Fatalf("tick %d: %+v", i, rep)
				}
				s.empty(st)
			}
			if c.ticks == 0 {
				s.state(st)
			}
		})
	}
}

func TestAddRefusesAWorktreeThatRunsCannotUse(t *testing.T) {
	f := newFake(t, true)
	st := NewStore(f.home)
	else1 := filepath.Join(filepath.Dir(f.repo), "elsewhere")
	git(t, f.repo, "worktree", "add", "-q", "-b", "far", else1, "run-1")
	git(t, f.repo, "checkout", "-q", "-b", "here", "run-1")
	for _, branch := range []string{"far", "here"} {
		if _, err := st.Add(personal(f), branch, stopNow); err == nil || !strings.Contains(err.Error(), ".wt/") {
			t.Errorf("%s: %v", branch, err)
		}
	}
	if err := os.RemoveAll(f.wt); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Add(personal(f), "run-1", stopNow); err == nil {
		t.Error("a deleted worktree was accepted")
	}
}

// Commits that come in while a reviewed branch waits to land are read first.
func TestMovedBranchIsReviewedAgainBeforeItLands(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	s := newScript(f, "", nil, f.run())
	if !TryStart("proj", "other") {
		t.Fatal("busy")
	}
	s.tick(st)
	if w := s.state(st); w.State != stLand || w.Cleared != f.head("run-1") {
		Finish("proj")
		t.Fatalf("%+v", w)
	}
	commit(t, f.wt, "late.txt", "late\n")
	s.tick(st)
	Finish("proj")
	s.ran("review,review")
	if rep := s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" {
		t.Fatalf("%+v", rep)
	}
	s.ran("review,review")
}

func TestReviewsOfOneBranchAreCapped(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	origin := f.originMain()
	s := newScript(f, "", nil, f.run())
	start, n := s.d.Stage.Dispatch, 0
	s.d.Stage.Dispatch = func(project, label, kind, prompt, cwd string) error { // each review sees a new commit
		if n++; n > maxReviews+2 {
			return ErrWait
		}
		err := start(project, label+fmt.Sprint(n), kind, prompt, cwd)
		commit(t, f.wt, fmt.Sprintf("more%d.txt", n), "x\n")
		return err
	}
	s.d.Finished = func(old func() ([]Run, error)) func() ([]Run, error) {
		return func() ([]Run, error) {
			runs, err := old()
			for i := range runs {
				if works, _ := st.Works(); len(works) == 1 && strings.HasPrefix(runs[i].Label, "land-") {
					runs[i].Label = works[0].Label
				}
			}
			return runs, err
		}
	}(s.d.Finished)
	rep := s.tick(st)
	if len(rep.Outcomes) != 1 || n != maxReviews {
		t.Fatalf("%d reviews: %+v", n, rep)
	}
	f.untouched(rep.Outcomes[0], StepReview, f.head("main"), origin)
	s.empty(st)
}

func TestSecondReviewThatBlocksGetsNoSecondRepair(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	s := newScript(f, blocked, func() { commit(t, f.wt, "fix.txt", "fixed\n") }, f.run())
	start := s.d.Stage.Dispatch
	s.d.Stage.Dispatch = func(project, label, kind, prompt, cwd string) error {
		err := start(project, label, kind, prompt, cwd)
		if kind == "build" {
			if err := st.Set("proj", false); err != nil { // holds it at land
				t.Error(err)
			}
		}
		return err
	}
	s.tick(st)
	commit(t, f.wt, "late.txt", "late\n")
	f.on("proj")
	rep := s.tick(st)
	s.ran("review,build,review")
	if len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "needs" || !strings.Contains(rep.Outcomes[0].Reason, "after the repair") {
		t.Fatalf("%+v", rep)
	}
}
