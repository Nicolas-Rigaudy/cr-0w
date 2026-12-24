package land

import (
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// amends makes the repair rewrite the run's commits: crow-runs then finds none of them.
func amends(t *testing.T, f *fake, s *script, runs *[]Run) {
	repairs(s, func() {
		write(t, filepath.Join(f.wt, "b.txt"), "fixed\n")
		git(t, f.wt, "commit", "-qa", "--amend", "-m", "other subject")
		r := &(*runs)[0]
		r.Auto, r.Unlanded, r.Unpushed, r.Branch, r.Main = false, 0, 0, "", ""
	})
}

func rowsOf(t *testing.T, s *script, st Store) map[string]Row {
	t.Helper()
	projects, _ := s.d.Projects()
	runs, _ := s.d.Finished()
	m, err := st.Rows(projects, runs)
	if err != nil {
		t.Fatal(err)
	}
	return m
}

func TestRewrittenBranchKeepsItsRow(t *testing.T) {
	t.Run("the check stays red", func(t *testing.T) {
		f, s, st, runs := autoFake(t, "", nil)
		amends(t, f, s, runs)
		s.d.Check = func([]string, string) (string, error) { return "failed: pytest", errors.New("exit 1") }
		asks(t, f, s, st, StepCheck, "failed: pytest")
		s.ran("review,build")
		row := rowsOf(t, s, st)["r1"]
		if row.Branch != "run-1" || row.Main != "main" || row.Cwd != f.wt || len(row.Commits) != 1 || !strings.Contains(row.Commits[0], "other subject") {
			t.Fatalf("%+v", row)
		}
		// Its Land button finds the branch, crow-runs' own row does not.
		if _, _, err := Find(s.d, "r1"); !errors.Is(err, ErrNothing) {
			t.Fatal(err)
		}
		r, _, err := st.Find(s.d, "r1")
		if err != nil || r.Branch != "run-1" || r.Unlanded != 1 {
			t.Fatalf("%+v %v", r, err)
		}
		// Landed by hand: nothing asks any more.
		git(t, f.repo, "merge", "-q", "--ff-only", "run-1")
		if row, on := rowsOf(t, s, st)["r1"]; on {
			t.Fatalf("landed: %+v", row)
		}
	})
	t.Run("a later run took the branch", func(t *testing.T) {
		f, s, st, runs := autoFake(t, "", nil)
		amends(t, f, s, runs)
		s.d.Check = func([]string, string) (string, error) { return "failed: pytest", errors.New("exit 1") }
		s.tick(st)
		*runs = append([]Run{{RunID: "r2", Project: "proj", Label: "more", Status: "done", Cwd: f.wt, Branch: "run-1"}}, *runs...)
		if row, on := rowsOf(t, s, st)["r1"]; on {
			t.Fatalf("%+v", row)
		}
	})
	t.Run("main waits for a push", func(t *testing.T) {
		f, s, st, runs := autoFake(t, blocked, nil)
		amends(t, f, s, runs)
		once := false
		s.d.Check = func([]string, string) (string, error) {
			if !once {
				once = true
				commit(t, f.repo, "mine.txt", "not pushed yet\n")
			}
			return "", nil
		}
		s.tick(st)
		if w := s.state(st); w.PushWait == "" {
			t.Fatalf("%+v", w)
		}
		if row := rowsOf(t, s, st)["r1"]; row.Branch != "run-1" || len(row.Commits) == 0 {
			t.Fatalf("%+v", row)
		}
		projects, _ := s.d.Projects()
		if m, err := st.AutoRuns(projects, *runs); err != nil || !strings.Contains(m["r1"], "once main is pushed") {
			t.Fatalf("%v %v", m, err)
		}
		if err := st.Set("proj", false); err != nil {
			t.Fatal(err)
		}
		if m, err := st.AutoRuns(projects, *runs); err != nil || len(m) != 0 {
			t.Fatalf("held: %v %v", m, err)
		}
	})
}

// The commits of a repair run belong to the run it repaired. It asks only when that run has no row for them.
func TestRepairRunLeavesTheAskToItsRun(t *testing.T) {
	project := []Project{{Name: "proj", Scope: "personal"}}
	repair := Run{RunID: "fix", Project: "proj", Label: "land-repair-run-1-abc", Status: "done", Cwd: "/wt", Branch: "run-1", Unlanded: 1, Ended: ended}
	own := Run{RunID: "r1", Project: "proj", Label: "build-thing", Status: "done", Cwd: "/wt", Branch: "run-1", Unlanded: 2}
	kept := own
	kept.Unlanded, kept.Branch, kept.Dismissed = 0, "", true
	lost := kept
	lost.Dismissed = false
	stop := Outcome{TS: "2026-12-22T09:05:00Z", RunID: "r1", Project: "proj", Branch: "run-1", State: "needs", Step: StepCheck, Reason: "failed: pytest"}
	old := stop
	old.TS = activated
	for name, c := range map[string]struct {
		runs        []Run
		stage       bool
		out         *Outcome
		quiet, stop bool
	}{
		"in the stage":               {runs: []Run{repair}, stage: true, quiet: true},
		"its run asks":               {runs: []Run{repair, own}, out: &stop, quiet: true},
		"its run was kept":           {runs: []Run{repair, kept}, quiet: true},
		"its run reads as empty":     {runs: []Run{repair, lost}},
		"its run left the window":    {runs: []Run{repair}, out: &stop, stop: true},
		"a stop from before the fix": {runs: []Run{repair}, out: &old},
	} {
		t.Run(name, func(t *testing.T) {
			st := NewStore(t.TempDir())
			if c.stage {
				if err := st.enter(Item{ID: "r1", Project: "proj", Branch: "run-1", Main: "main", State: stLand, Since: time.Now().Format(time.RFC3339)}); err != nil {
					t.Fatal(err)
				}
			}
			if c.out != nil {
				if err := st.Record(*c.out); err != nil {
					t.Fatal(err)
				}
			}
			m, err := st.Rows(project, c.runs)
			if row := m["fix"]; err != nil || (row.Quiet != "") != c.quiet || (row.Stop != nil) != c.stop {
				t.Fatalf("%+v %v", row, err)
			}
		})
	}
}
