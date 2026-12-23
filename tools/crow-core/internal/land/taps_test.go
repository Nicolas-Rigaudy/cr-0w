package land

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func tapRun(f *fake, id string) Run {
	r := f.run()
	r.RunID, r.Branch, r.Cwd = id, "run-"+id, f.repo+".wt/run-"+id
	return r
}

func TestTapsKeepTheirOrderAcrossAReload(t *testing.T) { // item_550, case 1
	f := newFake(t, false)
	now := time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC)
	for i, id := range []string{"b", "a", "c"} { // the clock goes back once
		if fresh, err := NewStore(f.home).Tap(tapRun(f, id), now.Add(-time.Duration(i)*time.Minute)); err != nil || !fresh {
			t.Fatalf("%s: %v %v", id, fresh, err)
		}
	}
	if fresh, err := NewStore(f.home).Tap(tapRun(f, "a"), now); err != nil || fresh {
		t.Fatalf("a second tap counts: %v %v", fresh, err)
	}
	taps, err := NewStore(f.home).Taps() // what a new core reads
	if err != nil || len(taps) != 3 || taps[0].ID != "b" || taps[1].ID != "a" || taps[2].ID != "c" {
		t.Fatalf("%+v %v", taps, err)
	}
}

func TestClaimTapWaitsForTheLandingAndTheRestart(t *testing.T) {
	f := newFake(t, false)
	st := NewStore(f.home)
	if _, err := st.Tap(f.run(), time.Now()); err != nil {
		t.Fatal(err)
	}
	if !TryStart("proj", "other") {
		t.Fatal("project taken")
	}
	if _, ok, err := st.ClaimTap("proj"); ok || err != nil {
		t.Fatalf("claimed during a landing: %v", err)
	}
	Finish("proj")
	Hold(true)
	_, ok, err := st.ClaimTap("proj")
	Hold(false)
	if ok || err != nil {
		t.Fatalf("claimed while a restart waits: %v", err)
	}
	w, ok, err := st.ClaimTap("proj")
	defer Finish("proj")
	if !ok || err != nil || w.ID != "r1" {
		t.Fatalf("%+v %v %v", w, ok, err)
	}
}

func TestATapSkipsTheReviewAndIsNotLandedByTheTick(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	if _, err := st.Tap(f.run(), time.Now()); err != nil {
		t.Fatal(err)
	}
	before := f.originMain()
	s := newScript(f, "", nil, f.run())
	if rep := s.tick(st); len(rep.Outcomes) != 0 {
		t.Fatalf("%+v", rep)
	}
	s.ran("")
	if f.originMain() != before {
		t.Fatal("the tick landed the tap")
	}
}

func TestATappedConflictIsRepairedThenLands(t *testing.T) { // case 3: a real conflict still goes to the repair
	f := newFake(t, true)
	st := f.on("proj")
	commit(t, f.wt, "a.txt", "run side\n")
	commit(t, f.repo, "a.txt", "main side\n")
	s := newScript(f, "", func() {
		_, _ = Git(f.wt, "rebase", "main")
		write(t, filepath.Join(f.wt, "a.txt"), "both\n")
		git(t, f.wt, "add", "a.txt")
		git(t, f.wt, "rebase", "--continue")
	}, f.run())
	if _, err := st.Tap(f.run(), time.Now()); err != nil {
		t.Fatal(err)
	}
	w, ok, err := st.ClaimTap("proj")
	if !ok || err != nil {
		t.Fatal(ok, err)
	}
	o, _, repair, err := st.LandTap(w, s.d)
	Finish("proj")
	if err != nil || !repair || o.Step != StepRebase {
		t.Fatalf("%+v repair %v %v", o, repair, err)
	}
	s.tick(st)
	s.ran("build")
	w, ok, err = st.ClaimTap("proj")
	if !ok || err != nil {
		t.Fatalf("not tapped again after the repair: %v", err)
	}
	o, _, repair, err = st.LandTap(w, s.d)
	Finish("proj")
	if err != nil || repair || o.State != "landed" || f.originMain() != f.head("run-1") {
		t.Fatalf("%+v repair %v %v", o, repair, err)
	}
	s.empty(st)
}

func TestLandTapDropsADismissedRun(t *testing.T) {
	f := newFake(t, true)
	st := NewStore(f.home)
	r := f.run()
	r.Dismissed = true
	if _, err := st.Tap(r, time.Now()); err != nil {
		t.Fatal(err)
	}
	w, _, _ := st.ClaimTap("proj")
	defer Finish("proj")
	before := f.originMain()
	o, _, _, err := st.LandTap(w, f.deps(r))
	if err != nil || o.State != "" || f.originMain() != before {
		t.Fatalf("%+v %v", o, err)
	}
	if taps, _ := st.Taps(); len(taps) != 0 {
		t.Fatalf("%+v", taps)
	}
}

func TestMainMovedDuringTheChecksIsRetried(t *testing.T) { // case 3
	for name, remote := range map[string]bool{"with a remote": true, "without": false} {
		t.Run(name, func(t *testing.T) {
			f := newFake(t, remote)
			d := f.deps()
			checks := 0
			d.Check = func([]string, string) (string, error) {
				if checks++; checks == 1 {
					commit(t, f.repo, "other.txt", "other\n")
				}
				return "", nil
			}
			o := Land(f.run(), personal(f), d)
			if o.State != "landed" || checks != 2 || f.head("main") != f.head("run-1") {
				t.Fatalf("%+v checks %d", o, checks)
			}
			git(t, f.repo, "cat-file", "-e", "main:other.txt")
			git(t, f.repo, "cat-file", "-e", "main:b.txt")
		})
	}
}

func TestMainMovingEveryTimeStops(t *testing.T) {
	f := newFake(t, false)
	d := f.deps()
	checks := 0
	d.Check = func([]string, string) (string, error) {
		checks++
		commit(t, f.repo, "other.txt", strings.Repeat("x\n", checks))
		return "", nil
	}
	o := Land(f.run(), personal(f), d)
	if o.State != "needs" || o.Step != StepMerge || checks != maxRounds || !strings.Contains(o.Reason, "new commits during each of 4 tries") {
		t.Fatalf("%+v checks %d", o, checks)
	}
}

func TestDirtyFilesTheLandingDoesNotTouchStayAsTheyAre(t *testing.T) { // case 4
	f := newFake(t, true)
	commit(t, f.repo, "c.txt", "c\n")
	git(t, f.repo, "push", "-q", "origin", "main")
	git(t, f.repo, "config", "merge.autoStash", "true")
	write(t, filepath.Join(f.repo, "a.txt"), "edited\n")
	write(t, filepath.Join(f.repo, "c.txt"), "staged\n")
	git(t, f.repo, "add", "c.txt")
	write(t, filepath.Join(f.repo, "new.txt"), "untracked\n")
	status := git(t, f.repo, "status", "--porcelain")
	o := Land(f.run(), personal(f), f.deps())
	if o.State != "landed" {
		t.Fatalf("%+v", o)
	}
	if now := git(t, f.repo, "status", "--porcelain"); now != status {
		t.Fatalf("status %q, was %q", now, status)
	}
	if b, _ := os.ReadFile(filepath.Join(f.repo, "a.txt")); string(b) != "edited\n" {
		t.Fatalf("a.txt %q", b)
	}
	if files := git(t, f.repo, "log", "--format=", "--name-only", "-1", "main"); files != "b.txt" {
		t.Fatalf("committed %q", files)
	}
}

func TestFilesInTheWayStopTheLanding(t *testing.T) { // case 4: nothing the owner did not commit is lost
	for name, set := range map[string]func(*testing.T, *fake) string{
		"untracked": func(t *testing.T, f *fake) string { write(t, filepath.Join(f.repo, "b.txt"), "mine\n"); return "b.txt" },
		"ignored": func(t *testing.T, f *fake) string {
			write(t, filepath.Join(f.repo, ".git", "info", "exclude"), "b.txt\n")
			write(t, filepath.Join(f.repo, "b.txt"), "mine\n")
			return "b.txt"
		},
		"a file where a folder comes": func(t *testing.T, f *fake) string {
			if err := os.Mkdir(filepath.Join(f.wt, "dir"), 0o755); err != nil {
				t.Fatal(err)
			}
			commit(t, f.wt, "dir/x.txt", "x\n")
			write(t, filepath.Join(f.repo, "dir"), "mine\n")
			return "dir"
		},
	} {
		t.Run(name, func(t *testing.T) {
			f := newFake(t, true)
			file := set(t, f)
			main, origin := f.head("main"), f.originMain()
			o := Land(f.run(), personal(f), f.deps())
			f.untouched(o, StepMainDirty, main, origin)
			if !strings.Contains(o.Reason, ": "+file+". ") {
				t.Fatalf("reason %q", o.Reason)
			}
			if b, _ := os.ReadFile(filepath.Join(f.repo, file)); string(b) != "mine\n" {
				t.Fatalf("%s is %q", file, b)
			}
		})
	}
}

func TestAFileEditedDuringTheChecksStopsBeforeThePush(t *testing.T) {
	f := newFake(t, true)
	main, origin := f.head("main"), f.originMain()
	d := f.deps()
	d.Check = func([]string, string) (string, error) {
		write(t, filepath.Join(f.repo, "b.txt"), "mine\n")
		return "", nil
	}
	f.untouched(Land(f.run(), personal(f), d), StepMainDirty, main, origin)
}

func TestTheRunsBranchIsTheOneThatLands(t *testing.T) { // case 2
	rows := FinishedRows(map[string]any{"finished": []any{
		map[string]any{"run_id": "r1", "cwd": "/main", "shipping": map[string]any{"branch": "item-1", "main": "main", "cwd": "/wt", "unpushed": 1.0}},
		map[string]any{"run_id": "r2", "project": "proj", "cwd": "/main", "shipping": map[string]any{"branch": "main", "main": "main", "unpushed": 1.0, "unclear": "two branches"}}}})
	if rows[0].Cwd != "/wt" || rows[0].Branch != "item-1" {
		t.Fatalf("%+v", rows[0])
	}
	f := newFake(t, true)
	if _, _, err := Find(f.deps(rows...), "r2"); err == nil || !strings.Contains(err.Error(), "two branches") {
		t.Fatalf("%v", err)
	}
	main, origin := f.head("main"), f.originMain()
	r := f.run()
	r.Branch = "elsewhere"
	f.untouched(Land(r, personal(f), f.deps()), StepWorktree, main, origin)
}
