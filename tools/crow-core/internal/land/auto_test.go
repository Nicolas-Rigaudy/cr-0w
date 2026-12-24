package land

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const (
	activated = "2026-12-22T08:00:00Z"
	ended     = "2026-12-22T09:00:00Z"
)

// autoFake is a finished run of a project that lands by itself since activated. change edits the project.
func autoFake(t *testing.T, final string, change func(*Project)) (*fake, *script, Store, *[]Run) {
	t.Helper()
	f := newFake(t, true)
	st := NewStore(f.home)
	r := f.run()
	r.Label, r.Ended, r.Auto = "build-thing", ended, true
	runs := &[]Run{r}
	s := newScript(f, final, nil)
	p := personal(f)
	p.Land = "auto"
	if change != nil {
		change(&p)
	}
	s.d.Projects = func() ([]Project, error) { return []Project{p}, nil }
	own := s.d.Finished // the review runs, started by the fake
	s.d.Finished = func() ([]Run, error) {
		got, err := own()
		return append(got, *runs...), err
	}
	if err := os.MkdirAll(filepath.Dir(st.Auto), 0o755); err != nil {
		t.Fatal(err)
	}
	write(t, st.Auto, `{"since":{"proj":"`+activated+`"}}`)
	return f, s, st, runs
}

// asks checks that the run stopped at step with why in its cause, main unmoved and nothing tried again.
func asks(t *testing.T, f *fake, s *script, st Store, step, why string) {
	t.Helper()
	main := f.head("main")
	s.tick(st)
	outs, err := st.Outcomes()
	o := outs["r1"]
	if err != nil || o.State != "needs" || o.Step != step || !strings.Contains(o.Reason, why) || !o.Auto {
		t.Fatalf("outcome %+v %v, want %s: %s", o, err, step, why)
	}
	if f.head("main") != main || len(s.pushes) != 0 {
		t.Fatalf("main moved, pushes %v", s.pushes)
	}
	s.empty(st)
	n := len(s.kinds)
	if rep := s.tick(st); len(rep.Outcomes) != 0 || len(s.kinds) != n {
		t.Fatalf("tried again: %+v", rep)
	}
}

// idle checks that a tick takes nothing in and starts nothing.
func idle(t *testing.T, f *fake, s *script, st Store) {
	t.Helper()
	main := f.head("main")
	if rep := s.tick(st); len(rep.Outcomes) != 0 || len(s.kinds) != 0 || f.head("main") != main {
		t.Fatalf("rep %+v runs %v", rep, s.kinds)
	}
	s.empty(st)
}

func TestAutoRunLandsWithoutAFlagOrATap(t *testing.T) {
	f, s, st, _ := autoFake(t, "", nil)
	commit(t, f.wt, "c.txt", "c\n")
	tip := git(t, f.wt, "rev-parse", "HEAD")
	rep := s.tick(st)
	s.ran("review")
	if len(rep.Outcomes) != 1 || f.head("main") != tip || f.originMain() != tip {
		t.Fatalf("rep %+v", rep)
	}
	o := rep.Outcomes[0]
	if o.State != "landed" || !o.Auto || o.Commits != 2 || o.Check != "make check" || o.Branch != "run-1" {
		t.Fatalf("outcome %+v", o)
	}
	if l := o.Line(); !strings.Contains(l, "2 commits") || !strings.Contains(l, "run-1") || !strings.Contains(l, "make check") {
		t.Fatalf("line %q", l)
	}
	s.empty(st)
	if _, err := os.Stat(st.Flags); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("flag file written: %v", err)
	}
}

func TestAutoNeverTakesTheseProjects(t *testing.T) {
	for name, change := range map[string]func(*Project){
		"work, whatever land says": func(p *Project) { p.Scope = "work" },
		"land: ask":                func(p *Project) { p.Land = "ask" },
		"no land key served":       func(p *Project) { p.Land = "" },
		"no check":                 func(p *Project) { p.Check = nil },
	} {
		t.Run(name, func(t *testing.T) {
			f, s, st, _ := autoFake(t, "", change)
			idle(t, f, s, st)
			if a, err := st.readAuto(); err != nil || len(a.Since) != 0 {
				t.Fatalf("still activated: %+v %v", a, err)
			}
		})
	}
}

func TestAutoNeverTakesTheseRuns(t *testing.T) {
	for name, change := range map[string]func(*Run){
		"not cleared by crow-runs": func(r *Run) { r.Auto = false },
		"failed":                   func(r *Run) { r.Status = "failed" },
		"kept on its branch":       func(r *Run) { r.Dismissed = true },
		"unclear branch":           func(r *Run) { r.Unclear = "two branches" },
		"on main":                  func(r *Run) { r.Branch = "main" },
		"nothing off main":         func(r *Run) { r.Unlanded = 0 },
		"ended before activation":  func(r *Run) { r.Ended = "2026-12-22T07:59:59Z" },
		"no end time":              func(r *Run) { r.Ended = "" },
		"a run of the stage":       func(r *Run) { r.Label = "land-repair-run-1-x" },
	} {
		t.Run(name, func(t *testing.T) {
			f, s, st, runs := autoFake(t, "", nil)
			change(&(*runs)[0])
			idle(t, f, s, st)
		})
	}
}

func TestAutoActivationLeavesTheBacklog(t *testing.T) {
	f, s, st, runs := autoFake(t, "", nil)
	if err := os.Remove(st.Auto); err != nil {
		t.Fatal(err)
	}
	idle(t, f, s, st) // the first tick stamps 10:00, the run ended at 9:00
	idle(t, f, s, st)
	if a, _ := st.readAuto(); a.Since["proj"] != "2026-12-22T10:00:00Z" {
		t.Fatalf("since %+v", a)
	}
	(*runs)[0].RunID, (*runs)[0].Ended = "r2", "2026-12-22T10:00:01Z"
	if rep := s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" {
		t.Fatalf("a run after activation: %+v", rep)
	}
}

func TestAutoFailuresAskOnceAndLeaveMain(t *testing.T) {
	red := func([]string, string) (string, error) { return "failed: pytest", errors.New("exit 1") }
	t.Run("red check the repair does not fix", func(t *testing.T) {
		f, s, st, _ := autoFake(t, "", nil)
		repairs(s, func() { commit(t, f.wt, "fix.txt", "x\n") })
		s.d.Check = red
		asks(t, f, s, st, StepCheck, "failed: pytest")
		s.ran("review,build")
	})
	t.Run("conflict the repair leaves", func(t *testing.T) {
		f, s, st, _ := autoFake(t, "", nil)
		commit(t, f.repo, "b.txt", "other\n")
		git(t, f.repo, "push", "-q", "origin", "main")
		asks(t, f, s, st, StepRebase, "b.txt")
		s.ran("review,build")
	})
	t.Run("blocking review the repair leaves", func(t *testing.T) {
		f, s, st, _ := autoFake(t, blocked, nil)
		asks(t, f, s, st, StepReview, "changed nothing")
		s.ran("review,build")
	})
	t.Run("red check after a repaired review", func(t *testing.T) {
		f, s, st, _ := autoFake(t, blocked, nil)
		repairs(s, func() { commit(t, f.wt, "fix.txt", "x\n") })
		s.d.Check = red
		asks(t, f, s, st, StepCheck, "failed: pytest")
		s.ran("review,build")
	})
	t.Run("changed file", func(t *testing.T) {
		f, s, st, _ := autoFake(t, "", nil)
		write(t, filepath.Join(f.wt, "a.txt"), "dirty\n")
		asks(t, f, s, st, StepWorktree, "uncommitted changes")
		s.ran("")
	})
	t.Run("untracked file", func(t *testing.T) {
		f, s, st, _ := autoFake(t, "", nil)
		write(t, filepath.Join(f.wt, "note.txt"), "forgotten\n")
		asks(t, f, s, st, StepWorktree, "note.txt")
		s.ran("")
	})
}

func TestAutoStopsWhenSomethingChangesUnderTheChecks(t *testing.T) {
	t.Run("kept on its branch", func(t *testing.T) {
		f, s, st, runs := autoFake(t, "", nil)
		main := f.head("main")
		s.d.Check = func([]string, string) (string, error) { (*runs)[0].Dismissed = true; return "", nil }
		if rep := s.tick(st); len(rep.Outcomes) != 0 || f.head("main") != main || len(s.pushes) != 0 {
			t.Fatalf("rep %+v pushes %v", rep, s.pushes)
		}
		s.empty(st)
	})
	t.Run("a file left in the worktree", func(t *testing.T) {
		f, s, st, _ := autoFake(t, "", nil)
		s.d.Check = func([]string, string) (string, error) {
			write(t, filepath.Join(f.wt, "left.txt"), "x")
			return "", nil
		}
		asks(t, f, s, st, StepWorktree, "left.txt")
	})
	t.Run("crow land off", func(t *testing.T) {
		f, s, st, _ := autoFake(t, "", nil)
		main := f.head("main")
		s.d.Check = func([]string, string) (string, error) { return "", st.Set("proj", false) }
		if rep := s.tick(st); len(rep.Outcomes) != 0 || f.head("main") != main {
			t.Fatalf("rep %+v", rep)
		}
		s.empty(st)
	})
}

func TestAutoKeptBranchStaysKept(t *testing.T) {
	f, s, st, runs := autoFake(t, "", nil)
	(*runs)[0].Dismissed = true
	idle(t, f, s, st)
	// The kept run left the window, a later one ended on its branch.
	(*runs)[0].RunID, (*runs)[0].Dismissed, (*runs)[0].Ended = "r2", false, "2026-12-22T09:30:00Z"
	idle(t, f, s, st)
}

func TestLandOffHoldsAnAutoProject(t *testing.T) {
	f, s, st, _ := autoFake(t, "", nil)
	if err := st.Set("proj", false); err != nil {
		t.Fatal(err)
	}
	idle(t, f, s, st)
	if err := st.Set("proj", true); err != nil {
		t.Fatal(err)
	}
	idle(t, f, s, st) // on again counts from now, the run ended before
}

func TestLandAskWinsOverTheFlag(t *testing.T) {
	f, s, st, runs := autoFake(t, "", func(p *Project) { p.Land = "ask" })
	(*runs)[0].Label = Label + "item_1"
	if err := st.Set("proj", true); err != nil {
		t.Fatal(err)
	}
	idle(t, f, s, st)
}

func TestAutoWaitsForTheLandingUnderWay(t *testing.T) {
	f, s, st, _ := autoFake(t, "", nil)
	main := f.head("main")
	if !TryStart("proj", "other") {
		t.Fatal("busy")
	}
	rep := s.tick(st)
	Finish("proj")
	if w, _ := st.Works(); len(rep.Outcomes) != 0 || f.head("main") != main || len(w) != 1 {
		t.Fatalf("rep %+v works %+v", rep, w)
	}
	if rep = s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" {
		t.Fatalf("rep %+v", rep)
	}
	s.ran("review")
}

func TestATapTakesOverAnAutoItem(t *testing.T) {
	_, s, st, runs := autoFake(t, "", nil)
	s.d.Stage.Slots = func() (int, int, error) { return 2, 2, nil }
	s.tick(st)
	if w, _ := st.Works(); len(w) != 1 || !w[0].Auto {
		t.Fatalf("works %+v", w)
	}
	if _, err := st.Tap((*runs)[0], time.Now()); err != nil {
		t.Fatal(err)
	}
	if w, _ := st.Works(); len(w) != 1 || w[0].Auto {
		t.Fatalf("works %+v", w)
	}
}

func TestAutoRunsNamesWhatLandsByItself(t *testing.T) {
	_, s, st, runs := autoFake(t, "", nil)
	projects, _ := s.d.Projects()
	auto := func() string {
		m, err := st.AutoRuns(projects, *runs)
		if err != nil {
			t.Fatal(err)
		}
		return m["r1"]
	}
	if auto() == "" {
		t.Fatal("not named before the tick takes it in")
	}
	s.d.Stage.Slots = func() (int, int, error) { return 2, 2, nil }
	s.tick(st)
	if auto() == "" {
		t.Fatal("not named in the stage")
	}
	(*runs)[0].Auto = false
	if auto() != "" {
		t.Fatalf("%q", auto())
	}
}

func TestAutoIsQuietWhileTheRegistryLoads(t *testing.T) {
	_, s, st, _ := autoFake(t, "", nil)
	s.d.Projects = func() ([]Project, error) { return nil, ErrLoading }
	if rep := s.tick(st); len(rep.Outcomes)+len(rep.Notes) != 0 {
		t.Fatalf("%+v", rep)
	}
	if a, _ := st.readAuto(); a.Since["proj"] != activated {
		t.Fatalf("since %+v", a)
	}
}

func TestFinishedRowsReadLandAuto(t *testing.T) {
	r := FinishedRows(map[string]any{"finished": []any{map[string]any{"run_id": "a", "ended_at": ended,
		"land_auto": map[string]any{"ok": false, "why": "its prompt is gone"}}}})
	if len(r) != 1 || r[0].Auto || r[0].AutoWhy != "its prompt is gone" || r[0].Ended != ended {
		t.Fatalf("%+v", r)
	}
}
