package land

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// ErrBusy is the refusal of a record while a landing of the project runs or a restart waits.
var ErrBusy = errors.New("a landing of the project runs or a core restart waits")

// Record has write add an Executions row to the doc of ref, in the folder it is given. For a personal
// project the doc is then committed alone: on the branch of run while its worktree holds commits off
// main, else on main. An uncommitted row in the main checkout would stop the landing of a branch that
// changes the same doc. A doc with other edits is written and left for the owner to commit.
func Record(p Project, run Run, ref string, write func(cwd string) error) error {
	if p.Scope != "personal" {
		return write(p.Path)
	}
	if !TryStart(p.Name, "record of "+ref) {
		return ErrBusy
	}
	defer Finish(p.Name)
	l := &lander{run: Run{Ref: ref}}
	cwd, commits := p.Path, false
	if st, err := os.Stat(run.Cwd); err == nil && st.IsDir() && run.Unlanded > 0 {
		b, err := l.git(run.Cwd, "rev-parse", "--abbrev-ref", "HEAD")
		if err == nil && b == run.Branch && b != run.Main && l.recordDoc(run.Cwd) != "" {
			cwd, commits = run.Cwd, true
		}
	}
	if !commits { // a checkout on another branch is in the way of no landing
		b, err := l.git(cwd, "rev-parse", "--abbrev-ref", "HEAD")
		commits = err == nil && (b == "main" || b == "master")
	}
	if err := write(cwd); err != nil || !commits {
		return err
	}
	doc := l.recordDoc(cwd)
	if doc == "" {
		return nil // Logics is not tracked here
	}
	top, err := l.git(cwd, "rev-parse", "--show-toplevel")
	if err != nil {
		return err
	}
	if dirty, err := l.git(top, "status", "--porcelain", "--", doc); err != nil || dirty == "" || !l.onlyRecord(top, doc) {
		return err
	}
	return l.commitRecord(top, doc)
}

// recordDoc is the tracked doc of the linked item in the checkout of cwd, from its top, empty when it has not exactly one.
func (l *lander) recordDoc(cwd string) string {
	top, err := l.git(cwd, "rev-parse", "--show-toplevel")
	if err != nil {
		return ""
	}
	out, err := l.git(top, "ls-files", "-z", "--", "logics")
	if err != nil {
		return ""
	}
	docs := slices.DeleteFunc(strings.Split(out, "\x00"), func(f string) bool { return !l.isDoc(f) })
	if len(docs) != 1 {
		return ""
	}
	return docs[0]
}

// isDoc reports whether file is the doc of the run's linked item.
func (l *lander) isDoc(file string) bool {
	ref := strings.TrimSuffix(filepath.Base(l.run.Ref), ".md")
	stem, md := strings.CutSuffix(filepath.Base(file), ".md")
	return l.run.Ref != "" && md && strings.HasPrefix(file, "logics/") && (stem == ref || strings.HasPrefix(stem, ref+"_"))
}

func (l *lander) commitRecord(top, doc string) error {
	_, err := l.git(top, "commit", "-q", "-m", "chg[MD]: "+itemID(l.run.Ref)+" run record", "--only", "--", doc)
	return err
}

// recordCommit reports whether the commit sha changes only Executions rows of Logics docs.
func (l *lander) recordCommit(top, sha string) bool {
	if _, err := l.git(top, "rev-parse", "-q", "--verify", sha+"^2"); err == nil {
		return false // a merge
	}
	// A summary line is a mode change, a new file or a deleted one.
	if sum, err := l.git(top, "diff", "--summary", "--no-renames", sha+"^", sha); err != nil || sum != "" {
		return false
	}
	out, err := l.git(top, "diff", "--name-only", "--no-renames", "-z", sha+"^", sha)
	files := strings.Split(strings.Trim(out, "\x00"), "\x00")
	return err == nil && !slices.ContainsFunc(files, func(f string) bool {
		if !strings.HasPrefix(f, "logics/") || !strings.HasSuffix(f, ".md") {
			return true
		}
		old, err1 := l.git(top, "show", sha+"^:"+f)
		now, err2 := l.git(top, "show", sha+":"+f)
		return err1 != nil || err2 != nil || withoutExecutions(old) != withoutExecutions(now)
	})
}
