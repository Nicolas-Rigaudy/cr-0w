package land

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// fake is a bare origin, its main checkout and one run worktree on branch run-1.
type fake struct {
	t                *testing.T
	origin, repo, wt string
	home             string
}

func git(t *testing.T, cwd string, args ...string) string {
	t.Helper()
	out, err := Git(cwd, args...)
	if err != nil {
		t.Fatalf("%v", err)
	}
	return out
}

func write(t *testing.T, path, text string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func commit(t *testing.T, cwd, file, text string) string {
	t.Helper()
	write(t, filepath.Join(cwd, file), text)
	git(t, cwd, "add", file)
	git(t, cwd, "commit", "-q", "-m", "chg[TXT]: "+file)
	return git(t, cwd, "rev-parse", "HEAD")
}

func newFake(t *testing.T, withRemote bool) *fake {
	t.Helper()
	t.Setenv("GIT_AUTHOR_NAME", "t")
	t.Setenv("GIT_AUTHOR_EMAIL", "t@example.invalid")
	t.Setenv("GIT_COMMITTER_NAME", "t")
	t.Setenv("GIT_COMMITTER_EMAIL", "t@example.invalid")
	t.Setenv("GIT_CONFIG_GLOBAL", "/dev/null")
	t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
	dir := t.TempDir()
	f := &fake{t: t, origin: filepath.Join(dir, "origin.git"), repo: filepath.Join(dir, "proj"), home: filepath.Join(dir, "home")}
	f.wt = f.repo + ".wt/run-1"
	if err := os.MkdirAll(f.repo, 0o755); err != nil {
		t.Fatal(err)
	}
	git(t, f.repo, "init", "-q", "-b", "main")
	commit(t, f.repo, "a.txt", "a\n")
	if withRemote {
		git(t, dir, "init", "-q", "--bare", "-b", "main", f.origin)
		git(t, f.repo, "remote", "add", "origin", f.origin)
		git(t, f.repo, "push", "-q", "origin", "main")
	}
	git(t, f.repo, "worktree", "add", "-q", "-b", "run-1", f.wt, "main")
	commit(t, f.wt, "b.txt", "b\n")
	return f
}

func (f *fake) run() Run {
	return Run{RunID: "r1", Project: "proj", Label: Label + "item_1", Status: "done", Cwd: f.wt, Branch: "run-1", Main: "main", Unlanded: 1, Unpushed: 1}
}

// Its review and repair runs end at once: the review passes, the repair changes nothing.
func (f *fake) deps(runs ...Run) Deps {
	return Deps{
		Finished: func() ([]Run, error) { return runs, nil },
		Stage: StageDeps{
			Slots: func() (int, int, error) { return 0, 2, nil },
			Dispatch: func(project, label, kind, _, cwd string) error {
				runs = append([]Run{{RunID: label, Project: project, Label: label, Status: "done", Cwd: cwd}}, runs...)
				return nil
			},
			Final: func(string) (string, error) { return `{"verdict":"pass","summary":"fine","findings":[]}`, nil },
			Post:  func(Draft) (string, error) { return "ask1", nil },
			Reply: func(string) (Reply, error) { return Reply{Open: true}, nil },
		},
		Projects: func() ([]Project, error) {
			return []Project{{Name: "proj", Path: f.repo, Scope: "personal", Check: []string{"make check"}}, {Name: "job", Path: f.repo, Scope: "work"}}, nil
		},
		Check:   func([]string, string) (string, error) { return "", nil },
		Prepush: func(string, string) (string, error) { return "", nil },
		Now:     func() time.Time { return time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC) },
	}
}

func personal(f *fake) Project {
	return Project{Name: "proj", Path: f.repo, Scope: "personal", Check: []string{"make check"}}
}

func (f *fake) head(ref string) string { return git(f.t, f.repo, "rev-parse", ref) }

func (f *fake) originMain() string { return git(f.t, f.origin, "rev-parse", "main") }

func (f *fake) on(project string) Store {
	st := NewStore(f.home)
	if err := st.Set(project, true); err != nil {
		f.t.Fatal(err)
	}
	return st
}

func TestOffByDefaultLandsNothing(t *testing.T) {
	f := newFake(t, true)
	before := f.originMain()
	rep, err := Tick(NewStore(f.home), f.deps(f.run()))
	if err != nil || len(rep.Outcomes) != 0 || f.originMain() != before {
		t.Fatalf("rep %+v err %v", rep, err)
	}
	if _, err := os.Stat(filepath.Join(f.home, "local", "land.json")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("flag file written while off: %v", err)
	}
}

func TestLandsOnOriginAndMain(t *testing.T) { // AC1
	f := newFake(t, true)
	tip := git(t, f.wt, "rev-parse", "HEAD")
	st := f.on("proj")
	rep, err := Tick(st, f.deps(f.run()))
	if err != nil || len(rep.Outcomes) != 1 {
		t.Fatalf("rep %+v err %v", rep, err)
	}
	o := rep.Outcomes[0]
	if o.State != "landed" || o.Commit != tip || !o.Pushed {
		t.Fatalf("outcome %+v", o)
	}
	if f.originMain() != tip || f.head("main") != tip {
		t.Fatalf("origin %s main %s want %s", f.originMain(), f.head("main"), tip)
	}
	if got := git(t, f.repo, "show", "HEAD:b.txt"); got != "b" {
		t.Fatalf("main checkout not fast-forwarded: %q", got)
	}
	got, _ := st.Outcomes()
	if got["r1"].State != "landed" {
		t.Fatalf("log %+v", got)
	}
	// A run already tried is never tried again.
	rep, _ = Tick(st, f.deps(f.run()))
	if len(rep.Outcomes) != 0 {
		t.Fatalf("second tick %+v", rep)
	}
}

func TestOriginMovedRebasesFirst(t *testing.T) { // AC1
	f := newFake(t, true)
	other := filepath.Join(t.TempDir(), "other")
	git(t, filepath.Dir(other), "clone", "-q", f.origin, other)
	moved := commit(t, other, "c.txt", "c\n")
	git(t, other, "push", "-q", "origin", "main")
	o := Land(f.run(), Project{Name: "proj", Path: f.repo, Scope: "personal", Check: []string{"make check"}}, f.deps())
	if o.State != "landed" {
		t.Fatalf("outcome %+v", o)
	}
	if f.originMain() != o.Commit || git(t, f.repo, "merge-base", "--is-ancestor", moved, o.Commit) != "" {
		t.Fatalf("origin %s commit %s", f.originMain(), o.Commit)
	}
}

func TestPushRaceRetriesOnce(t *testing.T) { // AC1: a moved origin is handled by rebase and retry once
	f := newFake(t, true)
	d := f.deps()
	pushes := 0
	d.Git = func(cwd string, args ...string) (string, error) {
		if args[0] == "push" {
			pushes++
			if pushes == 1 {
				return "", errors.New("rejected: fetch first")
			}
		}
		return Git(cwd, args...)
	}
	o := Land(f.run(), Project{Name: "proj", Path: f.repo, Scope: "personal", Check: []string{"make check"}}, d)
	if o.State != "landed" || pushes != 2 {
		t.Fatalf("outcome %+v pushes %d", o, pushes)
	}
}

// untouched asserts main, origin main and the run branch kept their commits.
func (f *fake) untouched(o Outcome, step, main, origin string) {
	f.t.Helper()
	if o.State != "needs" || o.Step != step {
		f.t.Fatalf("want needs at %s, got %+v", step, o)
	}
	if f.head("main") != main {
		f.t.Fatalf("main moved: %s -> %s", main, f.head("main"))
	}
	if origin != "" && f.originMain() != origin {
		f.t.Fatalf("origin main moved: %s -> %s", origin, f.originMain())
	}
}

func TestStopsLeaveMainUntouched(t *testing.T) { // AC2
	t.Run("check", func(t *testing.T) {
		f := newFake(t, true)
		main, origin := f.head("main"), f.originMain()
		d := f.deps()
		d.Check = func([]string, string) (string, error) { return "pytest: 2 failed", errors.New("exit 1") }
		f.untouched(Land(f.run(), personal(f), d), StepCheck, main, origin)
	})
	t.Run("prepush", func(t *testing.T) {
		f := newFake(t, true)
		main, origin := f.head("main"), f.originMain()
		d := f.deps()
		var line string
		d.Prepush = func(_, in string) (string, error) { line = in; return "denied pattern", errors.New("exit 1") }
		o := Land(f.run(), personal(f), d)
		f.untouched(o, StepPrepush, main, origin)
		if !strings.HasPrefix(line, "refs/heads/run-1 ") || !strings.Contains(line, " refs/heads/main "+origin) {
			t.Fatalf("pre-push line %q", line)
		}
	})
	t.Run("conflict", func(t *testing.T) {
		f := newFake(t, true)
		commit(t, f.wt, "a.txt", "run side\n")
		commit(t, f.repo, "a.txt", "main side\n")
		main, origin := f.head("main"), f.originMain()
		branch := f.head("run-1")
		o := Land(f.run(), personal(f), f.deps())
		f.untouched(o, StepRebase, main, origin)
		if !strings.Contains(o.Reason, "a.txt") || f.head("run-1") != branch {
			t.Fatalf("reason %q branch %s want %s", o.Reason, f.head("run-1"), branch)
		}
		if _, err := os.Stat(filepath.Join(git(t, f.wt, "rev-parse", "--absolute-git-dir"), "rebase-merge")); err == nil {
			t.Fatal("rebase left in progress")
		}
	})
	t.Run("dirty main checkout", func(t *testing.T) {
		f := newFake(t, true)
		commit(t, f.wt, "a.txt", "run side\n")
		write(t, filepath.Join(f.repo, "a.txt"), "edited\n")
		main, origin := f.head("main"), f.originMain()
		o := Land(f.run(), personal(f), f.deps())
		f.untouched(o, StepMainDirty, main, origin)
		if !strings.Contains(o.Reason, "a.txt") || !strings.Contains(o.Reason, "Commit or undo them there, then land again") {
			t.Fatalf("reason %q", o.Reason)
		}
	})
	t.Run("non fast-forward mains", func(t *testing.T) {
		f := newFake(t, true)
		other := filepath.Join(t.TempDir(), "other")
		git(t, filepath.Dir(other), "clone", "-q", f.origin, other)
		commit(t, other, "c.txt", "c\n")
		git(t, other, "push", "-q", "origin", "main")
		commit(t, f.repo, "d.txt", "d\n") // local main has its own commit: the mains diverged
		main, origin := f.head("main"), f.originMain()
		f.untouched(Land(f.run(), personal(f), f.deps()), StepDiverged, main, origin)
	})
	t.Run("push rejected twice", func(t *testing.T) {
		f := newFake(t, true)
		main, origin := f.head("main"), f.originMain()
		d := f.deps()
		d.Git = func(cwd string, args ...string) (string, error) {
			if args[0] == "push" {
				return "", errors.New("rejected: non-fast-forward")
			}
			return Git(cwd, args...)
		}
		f.untouched(Land(f.run(), personal(f), d), StepPush, main, origin)
	})
	t.Run("dirty run worktree", func(t *testing.T) {
		f := newFake(t, true)
		write(t, filepath.Join(f.wt, "b.txt"), "half done\n")
		main, origin := f.head("main"), f.originMain()
		f.untouched(Land(f.run(), personal(f), f.deps()), StepWorktree, main, origin)
	})
}

func TestNeedsOutcomeIsRecorded(t *testing.T) { // AC2: the needs row carries the step
	f := newFake(t, true)
	st := f.on("proj")
	d := f.deps(f.run())
	d.Check = func([]string, string) (string, error) { return "ruff: 3 errors", errors.New("exit 1") }
	if _, err := Tick(st, d); err != nil {
		t.Fatal(err)
	}
	got, _ := st.Outcomes()
	if o := got["r1"]; o.State != "needs" || o.Step != StepCheck || !strings.HasSuffix(o.Reason, "ruff: 3 errors") {
		t.Fatalf("log %+v", got)
	}
}

func TestWorkProjectNeverLanded(t *testing.T) { // AC3
	f := newFake(t, true)
	origin := f.originMain()
	st := f.on("job")
	r := f.run()
	r.Project = "job"
	pushed := false
	d := f.deps(r)
	d.Git = func(cwd string, args ...string) (string, error) {
		if args[0] == "push" {
			pushed = true
		}
		return Git(cwd, args...)
	}
	rep, err := Tick(st, d)
	if err != nil || len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "drafted" || pushed || f.originMain() != origin {
		t.Fatalf("rep %+v err %v pushed %v", rep, err, pushed)
	}
	if o := Land(r, Project{Name: "job", Path: f.repo, Scope: "work"}, d); o.State != "needs" || o.Step != StepScope || pushed {
		t.Fatalf("direct land %+v pushed %v", o, pushed)
	}
}

func TestOnlyDoneAutopilotRuns(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	manual, failed, dismissed, shipped := f.run(), f.run(), f.run(), f.run()
	manual.RunID, manual.Label = "m", "item-275-land"
	failed.RunID, failed.Status = "f", "failed"
	dismissed.RunID, dismissed.Dismissed = "d", true
	shipped.RunID, shipped.Unlanded, shipped.Unpushed = "s", 0, 0
	rep, err := Tick(st, f.deps(manual, failed, dismissed, shipped))
	if err != nil || len(rep.Outcomes) != 0 {
		t.Fatalf("rep %+v err %v", rep, err)
	}
}

func TestLocalOnlyRepoLandsOnMain(t *testing.T) { // AC1 without a remote: main is the target
	f := newFake(t, false)
	tip := git(t, f.wt, "rev-parse", "HEAD")
	o := Land(f.run(), Project{Name: "proj", Path: f.repo, Scope: "personal", Check: []string{"make check"}}, f.deps())
	if o.State != "landed" || o.Pushed || f.head("main") != tip {
		t.Fatalf("outcome %+v main %s", o, f.head("main"))
	}
}

func TestMainNotCheckedOutMovesByRef(t *testing.T) {
	f := newFake(t, false)
	git(t, f.repo, "checkout", "-q", "-b", "elsewhere")
	tip := git(t, f.wt, "rev-parse", "HEAD")
	o := Land(f.run(), Project{Name: "proj", Path: f.repo, Scope: "personal", Check: []string{"make check"}}, f.deps())
	if o.State != "landed" || f.head("main") != tip || git(t, f.repo, "rev-parse", "--abbrev-ref", "HEAD") != "elsewhere" {
		t.Fatalf("outcome %+v", o)
	}
}

func TestFinishedRows(t *testing.T) {
	m := map[string]any{"finished": []any{
		map[string]any{"run_id": "r1", "project": "proj", "label": "autopilot-item_1", "status": "done", "cwd": "/w", "logics_ref": "item_1",
			"dismissed": true, "shipping": map[string]any{"branch": "b", "main": "main", "unpushed": 2.0, "unlanded": 3.0}},
		map[string]any{"project": "no id"},
	}}
	got := FinishedRows(m)
	want := Run{RunID: "r1", Project: "proj", Label: "autopilot-item_1", Status: "done", Cwd: "/w", Ref: "item_1", Branch: "b", Main: "main", Unpushed: 2, Unlanded: 3, Dismissed: true}
	if len(got) != 1 || got[0] != want {
		t.Fatalf("got %+v", got)
	}
}

// item_499: the tick never lands a project the owner's tap is landing.
func TestTickSkipsABusyProject(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	if !TryStart("proj", "other") {
		t.Fatal("project already claimed")
	}
	rep, err := Tick(st, f.deps(f.run()))
	Finish("proj")
	if err != nil || len(rep.Outcomes) != 0 {
		t.Fatalf("tick landed a busy project: %+v %v", rep, err)
	}
	if TryStart("proj", "x") {
		Finish("proj")
	} else {
		t.Error("Finish did not release the project")
	}
}

func TestFindRefusals(t *testing.T) {
	f := newFake(t, true)
	r := f.run()
	job := r
	job.RunID, job.Project = "r2", "job"
	empty := r
	empty.RunID, empty.Unlanded, empty.Unpushed = "r3", 0, 0
	plain := r
	plain.RunID, plain.Label = "r4", "fix" // any label lands on the owner's tap
	d := f.deps(r, job, empty, plain)
	for id, want := range map[string]error{"nope": ErrUnknown, "r2": ErrScope, "r3": ErrNothing, "r4": nil, "r1": nil} {
		if _, _, err := Find(d, id); !errors.Is(err, want) {
			t.Errorf("%s: %v, want %v", id, err, want)
		}
	}
}

func TestNoDeclaredCheckIsNotLanded(t *testing.T) {
	f := newFake(t, true)
	main, origin := f.head("main"), f.originMain()
	d := f.deps()
	d.Check = func([]string, string) (string, error) { t.Error("a check ran"); return "", nil }
	p := personal(f)
	p.Check = nil
	o := Land(f.run(), p, d)
	f.untouched(o, StepCheck, main, origin)
	if !strings.Contains(o.Reason, "no check is declared for proj") {
		t.Fatalf("reason %q", o.Reason)
	}
}

func TestLandRunsTheProjectsOwnCheck(t *testing.T) {
	f := newFake(t, true)
	d := f.deps()
	var got []string
	var in string
	d.Check = func(cmds []string, cwd string) (string, error) { got, in = cmds, cwd; return "", nil }
	r := f.run()
	if o := Land(r, personal(f), d); o.State != "landed" || len(got) != 1 || got[0] != "make check" || in != r.Cwd {
		t.Fatalf("%+v ran %q in %q", o, got, in)
	}
}

// A run the tick leaves alone while a core restart waits is named, and lands after the hold.
func TestTickNamesWhatTheHoldKeepsBack(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	Hold(true)
	defer Hold(false)
	rep, err := Tick(st, f.deps(f.run()))
	if err != nil || len(rep.Outcomes) != 0 || len(rep.Held) != 1 || rep.Held[0] != "run r1 (proj)" {
		t.Fatalf("%+v %v", rep, err)
	}
	Hold(false)
	if rep, err = Tick(st, f.deps(f.run())); err != nil || len(rep.Held) != 0 || len(rep.Outcomes) != 1 {
		t.Fatalf("%+v %v", rep, err)
	}
}

// Commands a cut landing left in the worktree are stopped before the landing touches it.
func TestLandStopsTheOldCheckFirst(t *testing.T) {
	f := newFake(t, true)
	d := f.deps()
	main, origin, before := f.head("main"), f.originMain(), git(t, f.wt, "rev-parse", "HEAD")
	d.StopOld = func(cwd string) error { return errors.New("no bus") }
	d.Check = func([]string, string) (string, error) { t.Error("checked over the old check"); return "", nil }
	f.untouched(Land(f.run(), personal(f), d), StepWorktree, main, origin)
	if git(t, f.wt, "rev-parse", "HEAD") != before {
		t.Fatal("rebased over the old check")
	}
	var order []string
	d.StopOld = func(cwd string) error { order = append(order, "stop "+cwd); return nil }
	d.Check = func([]string, string) (string, error) { order = append(order, "check"); return "", nil }
	if o := Land(f.run(), personal(f), d); o.State != "landed" || strings.Join(order, ",") != "stop "+f.wt+",check" {
		t.Fatalf("%+v %q", o, order)
	}
}
