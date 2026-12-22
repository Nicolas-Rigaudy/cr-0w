package land

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const (
	itemDoc  = "logics/backlog/item_007_demo.md"
	itemText = "## item_007_demo - Demo\n\n# Problem\n- One.\n\n# Notes\n- Two.\n"
	execRows = "\n# Executions\n| Run id | State |\n| --- | --- |\n| r1 | succeeded |\n"
)

// newRecordFake is newFake with the doc of item_007 committed on the run branch.
func newRecordFake(t *testing.T) (*fake, Run) {
	t.Helper()
	f := newFake(t, true)
	if err := os.MkdirAll(filepath.Join(f.wt, filepath.Dir(itemDoc)), 0o755); err != nil {
		t.Fatal(err)
	}
	commit(t, f.wt, itemDoc, itemText)
	r := f.run()
	r.Ref = "item_007"
	return f, r
}

func TestLandsALeftoverRunRecord(t *testing.T) { // item_509 AC2
	for _, ref := range []string{"item_007", "item_007_demo"} {
		for _, staged := range []bool{false, true} {
			f, r := newRecordFake(t)
			r.Ref = ref
			write(t, filepath.Join(f.wt, itemDoc), itemText+execRows)
			if staged {
				git(t, f.wt, "add", itemDoc)
			}
			o := Land(r, personal(f), f.deps())
			if o.State != "landed" || f.head("main") != o.Commit || f.originMain() != o.Commit {
				t.Fatalf("%s staged %v: outcome %+v", ref, staged, o)
			}
			if got := git(t, f.repo, "log", "-1", "--format=%s", "main"); got != "chg[MD]: item_007 run record" {
				t.Fatalf("subject %q", got)
			}
			if got := git(t, f.repo, "show", "main:"+itemDoc); !strings.Contains(got, "| r1 | succeeded |") {
				t.Fatalf("record not on main: %q", got)
			}
			if got := git(t, f.wt, "status", "--porcelain"); got != "" {
				t.Fatalf("worktree still dirty: %q", got)
			}
		}
	}
}

func TestAnyOtherChangeRefusesAndNamesTheFile(t *testing.T) { // item_509 AC3
	other := "logics/backlog/item_008_other.md"
	cases := []struct {
		name  string
		setup func(f *fake, r *Run)
		file  string
		not   string
	}{
		{"another line of the doc", func(f *fake, _ *Run) {
			write(f.t, filepath.Join(f.wt, itemDoc), strings.Replace(itemText, "Two.", "Half.", 1)+execRows)
		}, itemDoc, ""},
		{"another line, only staged", func(f *fake, _ *Run) {
			write(f.t, filepath.Join(f.wt, itemDoc), strings.Replace(itemText, "Two.", "Half.", 1))
			git(f.t, f.wt, "add", itemDoc)
			write(f.t, filepath.Join(f.wt, itemDoc), itemText+execRows)
		}, itemDoc, ""},
		{"another file beside the record", func(f *fake, _ *Run) {
			write(f.t, filepath.Join(f.wt, itemDoc), itemText+execRows)
			write(f.t, filepath.Join(f.wt, "b.txt"), "half done\n")
		}, "b.txt", itemDoc},
		{"the record of another item", func(f *fake, _ *Run) {
			commit(f.t, f.wt, other, itemText)
			write(f.t, filepath.Join(f.wt, other), itemText+execRows)
		}, other, ""},
		{"a run without an item", func(f *fake, r *Run) {
			r.Ref = ""
			write(f.t, filepath.Join(f.wt, itemDoc), itemText+execRows)
		}, itemDoc, ""},
		{"the doc deleted", func(f *fake, _ *Run) {
			if err := os.Remove(filepath.Join(f.wt, itemDoc)); err != nil {
				f.t.Fatal(err)
			}
		}, itemDoc, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f, r := newRecordFake(t)
			f.t = t
			c.setup(f, &r)
			main, origin, tip := f.head("main"), f.originMain(), f.head("run-1")
			o := Land(r, personal(f), f.deps())
			f.untouched(o, StepWorktree, main, origin)
			if !strings.Contains(o.Reason, c.file) || (c.not != "" && strings.Contains(o.Reason, c.not)) {
				t.Fatalf("reason %q", o.Reason)
			}
			if f.head("run-1") != tip {
				t.Fatal("a refused run got a commit")
			}
		})
	}
}

func TestWorkRunWithALeftoverRecordIsUntouched(t *testing.T) { // item_509 AC4
	f, r := newRecordFake(t)
	write(t, filepath.Join(f.wt, itemDoc), itemText+execRows)
	main, origin, tip := f.head("main"), f.originMain(), f.head("run-1")
	o := Land(r, Project{Name: "job", Path: f.repo, Scope: "work"}, f.deps())
	f.untouched(o, StepScope, main, origin)
	if f.head("run-1") != tip {
		t.Fatal("a work run got a commit")
	}
}
