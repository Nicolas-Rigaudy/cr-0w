package land

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// newRowFake is newFake with the doc of item_007 on main and a run record committed on the run branch.
func newRowFake(t *testing.T) (*fake, Run) {
	t.Helper()
	f := newFake(t, true)
	if err := os.MkdirAll(filepath.Join(f.repo, filepath.Dir(itemDoc)), 0o755); err != nil {
		t.Fatal(err)
	}
	commit(t, f.repo, itemDoc, itemText)
	git(t, f.repo, "push", "-q", "origin", "main")
	git(t, f.wt, "rebase", "-q", "main")
	commit(t, f.wt, itemDoc, itemText+execRows)
	r := f.run()
	r.Ref = "item_007"
	return f, r
}

// addRow appends an answer row to the doc of item_007, as logics-manager does.
func addRow(t *testing.T, cwds *[]string) func(string) error {
	return func(cwd string) error {
		*cwds = append(*cwds, cwd)
		p := filepath.Join(cwd, itemDoc)
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		text := string(b)
		if !strings.Contains(text, "# Executions") {
			text += "\n# Executions\n| Run id | State |\n| --- | --- |\n"
		}
		write(t, p, text+"| ask-1 | closed |\n")
		return nil
	}
}

func TestAnAnswerBeforeTheLandingDoesNotStopIt(t *testing.T) { // item_553
	f, r := newRowFake(t)
	var cwds []string
	if err := Record(personal(f), r, r.Ref, addRow(t, &cwds)); err != nil {
		t.Fatal(err)
	}
	if len(cwds) != 1 || cwds[0] != f.wt || git(t, f.repo, "status", "--porcelain") != "" || git(t, f.wt, "status", "--porcelain") != "" {
		t.Fatalf("written in %v, a checkout is dirty", cwds)
	}
	if o := Land(r, personal(f), f.deps()); o.State != "landed" {
		t.Fatalf("%+v", o)
	}
	if got := git(t, f.repo, "show", "main:"+itemDoc); !strings.Contains(got, "| r1 | succeeded |\n| ask-1 | closed |") {
		t.Fatalf("rows on main: %q", got)
	}
}

func TestAnAnswerWithNothingOffMainIsCommittedOnMain(t *testing.T) {
	f, _ := newRowFake(t)
	write(t, filepath.Join(f.repo, "a.txt"), "edited\n")
	var cwds []string
	if err := Record(personal(f), Run{}, "item_007", addRow(t, &cwds)); err != nil {
		t.Fatal(err)
	}
	if got := git(t, f.repo, "log", "-1", "--format=%s", "--name-only", "main"); got != "chg[MD]: item_007 run record\n\n"+itemDoc {
		t.Fatalf("commit %q", got)
	}
	if got := git(t, f.repo, "diff", "--name-only"); got != "a.txt" {
		t.Fatalf("left dirty: %q", got)
	}
}

func TestADocWithOtherEditsIsWrittenAndNotCommitted(t *testing.T) {
	f, _ := newRowFake(t)
	main := f.head("main")
	write(t, filepath.Join(f.repo, itemDoc), strings.Replace(itemText, "Two.", "Half.", 1))
	var cwds []string
	if err := Record(personal(f), Run{}, "item_007", addRow(t, &cwds)); err != nil || f.head("main") != main {
		t.Fatalf("err %v, main moved %v", err, f.head("main") != main)
	}
}

func TestARecordWaitsForTheLanding(t *testing.T) {
	f, r := newRowFake(t)
	if !TryStart("proj", "r9") {
		t.Fatal("not claimed")
	}
	defer Finish("proj")
	var cwds []string
	if err := Record(personal(f), r, r.Ref, addRow(t, &cwds)); !errors.Is(err, ErrBusy) || len(cwds) != 0 {
		t.Fatalf("err %v, written in %v", err, cwds)
	}
}

// Rows left unpushed on main do not hold an automatic landing back. Any other commit still does.
func TestAutoLandsOverAnUnpushedRecordOnMain(t *testing.T) {
	f, s, st, _ := autoFake(t, "", nil)
	if err := os.MkdirAll(filepath.Join(f.repo, filepath.Dir(itemDoc)), 0o755); err != nil {
		t.Fatal(err)
	}
	commit(t, f.repo, itemDoc, itemText)
	git(t, f.repo, "push", "-q", "origin", "main")
	var cwds []string
	if err := Record(personal(f), Run{}, "item_007", addRow(t, &cwds)); err != nil {
		t.Fatal(err)
	}
	if rep := s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" || f.originMain() != f.head("main") {
		t.Fatalf("rep %+v", rep)
	}
	l := &lander{}
	if sha := commit(t, f.repo, itemDoc, itemText+"- Three.\n"); l.recordCommit(f.repo, sha) {
		t.Fatal("a changed note passed as a run record")
	}
}
