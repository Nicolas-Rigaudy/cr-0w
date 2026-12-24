package land

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// repairs makes the repair run of s do fix in the worktree.
func repairs(s *script, fix func()) {
	start := s.d.Stage.Dispatch
	s.d.Stage.Dispatch = func(project, label, kind, prompt, cwd string) error {
		if kind == "build" {
			fix()
		}
		return start(project, label, kind, prompt, cwd)
	}
}

// landsRepaired checks that one tick reviewed, repaired and landed the run, with cause in the repair prompt.
func landsRepaired(t *testing.T, f *fake, s *script, st Store, cause string) {
	t.Helper()
	rep := s.tick(st)
	s.ran("review,build")
	if !strings.Contains(s.prompts[1], cause) {
		t.Fatalf("repair prompt:\n%s", s.prompts[1])
	}
	if len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" || !rep.Outcomes[0].Auto || f.originMain() != f.head("run-1") {
		t.Fatalf("%+v", rep)
	}
	s.empty(st)
}

func TestAutoRunIsRepairedThenLands(t *testing.T) {
	t.Run("blocking review", func(t *testing.T) {
		f, s, st, _ := autoFake(t, blocked, nil)
		repairs(s, func() { commit(t, f.wt, "fix.txt", "x\n") })
		landsRepaired(t, f, s, st, "off by one")
	})
	t.Run("conflict", func(t *testing.T) {
		f, s, st, _ := autoFake(t, "", nil)
		commit(t, f.repo, "b.txt", "other\n")
		git(t, f.repo, "push", "-q", "origin", "main")
		repairs(s, func() {
			_, _ = Git(f.wt, "rebase", "main")
			write(t, filepath.Join(f.wt, "b.txt"), "both\n")
			git(t, f.wt, "add", "b.txt")
			git(t, f.wt, "rebase", "--continue")
		})
		landsRepaired(t, f, s, st, "conflict in b.txt")
	})
	t.Run("red check", func(t *testing.T) {
		f, s, st, _ := autoFake(t, "", nil)
		repairs(s, func() { commit(t, f.wt, "fix.txt", "x\n") })
		s.d.Check = func(_ []string, cwd string) (string, error) {
			if _, err := os.Stat(filepath.Join(cwd, "fix.txt")); err != nil {
				return "failed: pytest", errors.New("exit 1")
			}
			return "", nil
		}
		landsRepaired(t, f, s, st, "failed: pytest")
	})
	// crow-runs finds none of the run's own: no row, or one with main's commits when main moved meanwhile.
	for name, moved := range map[string]bool{"the repair rewrote the commits": false, "the repair rewrote the commits on a newer main": true} {
		t.Run(name, func(t *testing.T) {
			f, s, st, runs := autoFake(t, blocked, nil)
			if moved {
				commit(t, f.repo, "main.txt", "x\n")
				git(t, f.repo, "push", "-q", "origin", "main")
			}
			repairs(s, func() {
				git(t, f.wt, "rebase", "-q", "main")
				write(t, filepath.Join(f.wt, "b.txt"), "fixed\n")
				git(t, f.wt, "commit", "-qa", "--amend", "-m", "other subject")
				r := &(*runs)[0]
				r.Auto, r.Unlanded, r.Unpushed = false, 0, 0
				if !moved {
					r.Branch, r.Main = "", ""
				}
			})
			landsRepaired(t, f, s, st, "off by one")
		})
	}
}

// Commits after the repair are reviewed. A block then ends the entry, with no second repair.
func TestAutoBlockedAgainAfterTheRepairAsks(t *testing.T) {
	f, s, st, _ := autoFake(t, blocked, nil)
	repairs(s, func() {
		commit(t, f.wt, "fix.txt", "x\n")
	})
	own := s.d.Finished
	s.d.Finished = func() ([]Run, error) { // the repair run still goes
		got, err := own()
		if len(got) > 0 && strings.HasPrefix(got[0].Label, "land-repair-") {
			got = append([]Run{}, got...)
			got[0].Status = "limit"
		}
		return got, err
	}
	s.tick(st)
	s.ran("review,build")
	if w := s.state(st); w.State != stRepairing || !w.Auto {
		t.Fatalf("%+v", w)
	}
	s.d.Finished = own
	if !TryStart("proj", "other") {
		t.Fatal("busy")
	}
	s.tick(st) // repaired, another branch lands
	if w := s.state(st); w.State != stLand {
		t.Fatalf("%+v", w)
	}
	Finish("proj")
	commit(t, f.wt, "late.txt", "x\n")
	asks(t, f, s, st, StepReview, "blocked again after the repair")
	s.ran("review,build,review")
}

func TestAutoRepairIsHeld(t *testing.T) {
	for name, hold := range map[string]func(Store, *Run) error{
		"kept on its branch":     func(_ Store, r *Run) error { r.Dismissed = true; return nil },
		"crow land off":          func(st Store, _ *Run) error { return st.Set("proj", false) },
		"reserved for the owner": func(_ Store, r *Run) error { r.Auto, r.AutoWhy = false, "its item says: do not land"; return nil },
	} {
		t.Run(name+" before the repair", func(t *testing.T) {
			f, s, st, runs := autoFake(t, blocked, nil)
			main, final := f.originMain(), s.d.Stage.Final
			s.d.Stage.Final = func(id string) (string, error) {
				if err := hold(st, &(*runs)[0]); err != nil {
					t.Error(err)
				}
				return final(id)
			}
			s.tick(st)
			s.tick(st)
			s.ran("review")
			s.empty(st)
			if f.originMain() != main {
				t.Fatal("main moved")
			}
		})
		t.Run(name+" during the repair", func(t *testing.T) {
			f, s, st, runs := autoFake(t, blocked, nil)
			main := f.originMain()
			repairs(s, func() {
				commit(t, f.wt, "fix.txt", "x\n")
				if err := hold(st, &(*runs)[0]); err != nil {
					t.Error(err)
				}
			})
			s.tick(st)
			if rep := s.tick(st); len(rep.Outcomes) != 0 || f.originMain() != main {
				t.Fatalf("%+v", rep)
			}
			s.ran("review,build")
			s.empty(st)
		})
	}
}

// While the repair rebases, HEAD is detached and crow-runs does not find the branch in its worktree.
func TestAutoRepairKeepsItsItemDuringARebase(t *testing.T) {
	gone := func(r *Run, f *fake) { // a run that started in the main checkout
		r.Auto, r.Unlanded, r.Cwd = false, 1, f.repo
		r.Unclear = "the worktree of run-1 is gone. The branch still holds the work"
		r.AutoWhy = r.Unclear
	}
	detached := func(r *Run, _ *fake) { // a run that started in the worktree
		r.Auto, r.Unlanded, r.Branch, r.AutoWhy = false, 1, "HEAD", "the commits are on no branch of their own"
	}
	later := func(f *fake, cwd, branch string) Run {
		r := f.run()
		r.RunID, r.Label, r.Ended, r.Cwd, r.Branch, r.Unlanded = "r2", "build-more", "2026-12-22T10:00:00Z", cwd, branch, 0
		return r
	}
	for name, c := range map[string]struct {
		row  func(*Run, *fake)
		hold func(*fake, Store, *[]Run) error // nil: the item goes on
	}{
		"started in the main checkout": {gone, nil},
		"started in the worktree":      {detached, nil},
		"kept on its branch":           {gone, func(_ *fake, _ Store, runs *[]Run) error { (*runs)[0].Dismissed = true; return nil }},
		"crow land off":                {gone, func(_ *fake, st Store, _ *[]Run) error { return st.Set("proj", false) }},
		"a later run on the branch": {gone, func(f *fake, _ Store, runs *[]Run) error {
			*runs = append([]Run{later(f, f.wt, "")}, *runs...)
			return nil
		}},
	} {
		t.Run(name, func(t *testing.T) {
			f, s, st, runs := autoFake(t, "", nil)
			commit(t, f.repo, "b.txt", "other\n")
			git(t, f.repo, "push", "-q", "origin", "main")
			clear := (*runs)[0]
			repairs(s, func() {
				_, _ = Git(f.wt, "rebase", "main") // stops on the conflict
				c.row(&(*runs)[0], f)
			})
			own, going := s.d.Finished, true
			s.d.Finished = func() ([]Run, error) {
				got, err := own()
				got = append([]Run{}, got...)
				for i := range got {
					if going && strings.HasPrefix(got[i].Label, "land-repair-") {
						got[i].Status = "limit"
					}
				}
				return got, err
			}
			s.tick(st)
			s.ran("review,build")
			main := f.originMain()
			if c.hold != nil {
				if err := c.hold(f, st, runs); err != nil {
					t.Fatal(err)
				}
				if rep := s.tick(st); len(rep.Outcomes) != 0 || f.originMain() != main {
					t.Fatalf("%+v", rep)
				}
				s.empty(st)
				return
			}
			*runs = append([]Run{later(f, f.repo, "")}, *runs...) // another run of the main checkout is none of its branch
			for range 2 {
				s.tick(st)
				if w := s.state(st); w.State != stRepairing || !w.Repaired {
					t.Fatalf("%+v", w)
				}
			}
			projects, _ := s.d.Projects()
			if m, err := st.AutoRuns(projects, *runs); err != nil || !strings.Contains(m["r1"], "repair of its branch, under way") {
				t.Fatalf("%v %v", m, err)
			}
			write(t, filepath.Join(f.wt, "b.txt"), "both\n")
			git(t, f.wt, "add", "b.txt")
			git(t, f.wt, "-c", "core.editor=true", "rebase", "--continue")
			(*runs)[1], going = clear, false
			if rep := s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" || f.originMain() != f.head("run-1") {
				t.Fatalf("%+v", rep)
			}
			s.ran("review,build")
			s.empty(st)
		})
	}
}

func TestAutoWaitsForThePushOfMain(t *testing.T) {
	waits := func(t *testing.T, f *fake, s *script, st Store, runs []Run, state string) {
		t.Helper()
		origin := f.originMain()
		for range 2 {
			if rep := s.tick(st); len(rep.Outcomes) != 0 || f.originMain() != origin || state != "" && s.state(st).State != state {
				t.Fatalf("%+v at %+v", rep, s.state(st))
			}
		}
		projects, _ := s.d.Projects()
		if m, err := st.AutoRuns(projects, runs); err != nil || !strings.Contains(m["r1"], "once main is pushed") {
			t.Fatalf("%v %v", m, err)
		}
	}
	lands := func(t *testing.T, f *fake, s *script, st Store) {
		t.Helper()
		git(t, f.repo, "push", "-q", "origin", "main")
		if rep := s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" || f.originMain() != f.head("run-1") {
			t.Fatalf("%+v", rep)
		}
		s.empty(st)
	}
	t.Run("before the review", func(t *testing.T) {
		f, s, st, runs := autoFake(t, "", nil)
		commit(t, f.repo, "mine.txt", "not pushed yet\n")
		waits(t, f, s, st, *runs, stReview)
		s.ran("")
		lands(t, f, s, st)
		s.ran("review")
	})
	t.Run("after the repair", func(t *testing.T) { // neither the review nor the repair runs again
		f, s, st, runs := autoFake(t, blocked, nil)
		repairs(s, func() {
			commit(t, f.wt, "fix.txt", "x\n")
			commit(t, f.repo, "mine.txt", "not pushed yet\n")
		})
		waits(t, f, s, st, *runs, stLand)
		lands(t, f, s, st)
		s.ran("review,build")
	})
	t.Run("during the checks", func(t *testing.T) {
		f, s, st, runs := autoFake(t, "", nil)
		once := false
		s.d.Check = func([]string, string) (string, error) {
			if !once {
				once = true
				commit(t, f.repo, "mine.txt", "not pushed yet\n")
			}
			return "", nil
		}
		waits(t, f, s, st, *runs, "")
		lands(t, f, s, st)
		s.ran("review,review") // the landing had rebased the branch on the new commit: it is read again
	})
	// The repair amended the commits: crow-runs names the run's branch or not, a later run on it still counts.
	for name, branch := range map[string]string{"a later run on the amended branch": "run-1", "a later run on the amended branch, not named by its run": ""} {
		t.Run(name, func(t *testing.T) {
			f, s, st, runs := autoFake(t, blocked, nil)
			repairs(s, func() {
				write(t, filepath.Join(f.wt, "b.txt"), "fixed\n")
				git(t, f.wt, "commit", "-qa", "--amend", "-m", "other subject")
				commit(t, f.repo, "mine.txt", "not pushed yet\n")
				r := &(*runs)[0]
				r.Auto, r.Branch, r.Unlanded, r.Unpushed = false, branch, 0, 0
			})
			waits(t, f, s, st, *runs, stLand)
			s.d.Stage.Final = func(string) (string, error) { return `{"verdict":"pass","summary":"fine","findings":[]}`, nil }
			commit(t, f.wt, "later.txt", "x\n")
			later := f.run()
			later.RunID, later.Label, later.Ended = "r2", "build-more", "2026-12-22T10:00:00Z"
			later.AutoWhy = "its item says: do not land"
			*runs = append([]Run{later}, *runs...)
			git(t, f.repo, "push", "-q", "origin", "main")
			main := f.originMain()
			if rep := s.tick(st); len(rep.Outcomes) != 0 || f.originMain() != main {
				t.Fatalf("%+v", rep)
			}
			s.ran("review,build")
			s.empty(st)
		})
	}
	t.Run("kept on its branch", func(t *testing.T) {
		f, s, st, runs := autoFake(t, "", nil)
		commit(t, f.repo, "mine.txt", "not pushed yet\n")
		waits(t, f, s, st, *runs, stReview)
		(*runs)[0].Dismissed = true
		git(t, f.repo, "push", "-q", "origin", "main")
		idle(t, f, s, st)
	})
}

// A tap on an automatic branch keeps its one repair. A tap that could not be logged gives the branch back.
func TestATapKeepsTheRepairOfAnAutoItem(t *testing.T) {
	f, s, st, runs := autoFake(t, "", nil)
	slots := s.d.Stage.Slots
	s.d.Stage.Slots = func() (int, int, error) { return 2, 2, nil }
	s.tick(st)
	s.d.Stage.Slots = slots
	commit(t, f.repo, "b.txt", "other\n")
	for _, off := range []bool{false, true} {
		if _, err := st.Tap((*runs)[0], time.Now()); err != nil {
			t.Fatal(err)
		}
		if off {
			if err := st.Set("proj", false); err != nil {
				t.Fatal(err)
			}
		}
		w, ok, err := st.ClaimTap("proj")
		if !ok || err != nil {
			t.Fatal(ok, err)
		}
		_, _, repair, err := st.LandTap(w, s.d)
		Finish("proj")
		if err != nil || repair == off {
			t.Fatalf("land off %v: repair %v %v", off, repair, err)
		}
		if off {
			continue
		}
		if err := st.Untap("r1"); err != nil {
			t.Fatal(err)
		}
		if w := s.state(st); !w.Auto || w.Tap != "" || w.State != stRepair {
			t.Fatalf("%+v", w)
		}
	}
}
