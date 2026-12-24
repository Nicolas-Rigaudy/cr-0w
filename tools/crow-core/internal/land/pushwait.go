package land

import (
	"fmt"
	"slices"
	"strings"
)

// A landing pushes local main as it stands. An automatic one never pushes commits that somebody else left
// unpushed there: it keeps its place in the stage, with its review and its repair, until main is pushed.

// waitPush keeps the automatic item w in its state when it stopped at step because of such commits.
func (s *stage) waitPush(w *Item, step, why string) (bool, error) {
	if step != StepDiverged || !unpushed(*w) {
		return false, nil
	}
	if w.PushWait == "" {
		s.rep.Notes = append(s.rep.Notes, fmt.Sprintf("land %s: %s waits until %s is pushed: %s", w.Project, w.Branch, w.Main, why))
	}
	if w.PushWait == why {
		return true, nil
	}
	w.PushWait, w.WaitUntil, w.WaitFor = why, "", "" // the wait for a clean checkout starts again after the push
	return true, s.st.save(*w)
}

// unpushed counts the commits of local main that its remote lacks, run records apart.
func (l *lander) unpushed(dir, remote, main string) (int, error) {
	out, err := l.git(dir, "rev-list", "refs/remotes/"+remote+"/"+main+"..refs/heads/"+main)
	if err != nil {
		return 0, err
	}
	return len(slices.DeleteFunc(strings.Fields(out), func(sha string) bool { return l.recordCommit(dir, sha) })), nil
}

// unpushed reports whether local main has such commits. An unreadable main has none: that stop asks.
func unpushed(w Item) bool {
	l := &lander{}
	remote := l.remote(w.Cwd)
	if remote == "" {
		return false
	}
	n, err := l.unpushed(w.Cwd, remote, w.Main)
	return err == nil && n > 0
}
