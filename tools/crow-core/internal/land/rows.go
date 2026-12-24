package land

import (
	"cmp"
	"errors"
	"slices"
	"strings"
	"time"
)

// crow-runs reads a finished run by its own commits. It cannot see that the stage rewrote them, nor that a
// repair run committed for another run. Desk and the Land tap take that from here.

// Row is what the stage knows about a finished run that crow-runs does not.
type Row struct {
	// The branch that holds the run's work since its repair rewrote the commits. Empty: crow-runs has it right.
	Branch, Main, Cwd string
	Commits           []string // one line each, those main lacks
	Quiet             string   // why this run of the stage asks nothing, empty when it asks
	Stop              *Outcome // the stop of the branch, on a repair run whose repaired run has no row
}

// stageRun reports whether the stage started r (stage.start).
func (r Run) stageRun() bool {
	return strings.HasPrefix(r.Label, "land-review-") || strings.HasPrefix(r.Label, "land-repair-")
}

// Rows are the finished runs the stage knows more about, by run id. runs is newest first.
func (s Store) Rows(projects []Project, runs []Run) (map[string]Row, error) {
	outcomes, err1 := s.Outcomes()
	works, err2 := s.Works()
	if err := errors.Join(err1, err2); err != nil {
		return nil, err
	}
	out := map[string]Row{}
	for _, r := range runs {
		if row, ok := rewritten(r, projects, runs, works, outcomes[r.RunID]); ok {
			out[r.RunID] = row
		}
	}
	for _, r := range runs {
		if r.stageRun() && r.Status == "done" && r.Branch != "" {
			out[r.RunID] = stageRow(r, runs, works, outcomes, out)
		}
	}
	return out, nil
}

// rewritten finds the branch of a run that crow-runs sees nothing unlanded of, while its landing is under way or stopped.
func rewritten(r Run, projects []Project, runs []Run, works []Item, o Outcome) (Row, bool) {
	i := slices.IndexFunc(projects, func(p Project) bool { return p.Name == r.Project })
	if i < 0 || projects[i].Scope != "personal" || r.Status != "done" || r.Dismissed || r.Unlanded > 0 || r.Unclear != "" {
		return Row{}, false
	}
	row := Row{}
	if j := slices.IndexFunc(works, func(w Item) bool { return w.ID == r.RunID && w.Repaired }); j >= 0 {
		row = Row{Branch: works[j].Branch, Main: works[j].Main}
	} else if o.State == "needs" && o.Branch != "" && !laterRun(runs, r, o.Branch) {
		row = Row{Branch: o.Branch, Main: cmp.Or(o.Main, "main")}
	} else {
		return row, false
	}
	var err error
	if row.Cwd, err = (&lander{}).holder(projects[i].Path, row.Branch); err != nil || row.Cwd == "" {
		return row, false // its worktree is gone: nothing can land from it
	}
	log, err := Git(row.Cwd, "log", "--oneline", "--no-merges", "--cherry-pick", "--right-only", "refs/heads/"+row.Main+"...refs/heads/"+row.Branch)
	if err != nil || strings.TrimSpace(log) == "" {
		return row, false
	}
	row.Commits = strings.Split(strings.TrimSpace(log), "\n")
	return row, true
}

// stageRow says who asks for the commits of the stage's own run r: the stage while it has the branch, then the
// row of the run it worked for. r asks itself only when neither does, with the stop of the branch.
func stageRow(r Run, runs []Run, works []Item, outcomes map[string]Outcome, rows map[string]Row) Row {
	if slices.ContainsFunc(works, func(w Item) bool { return w.Project == r.Project && w.Branch == r.Branch }) {
		return Row{Quiet: r.Branch + " is on its way through the land stage"}
	}
	ended, _ := time.Parse(time.RFC3339, r.Ended)
	since := func(o Outcome) bool { // a stop or a landing from before r says nothing about it
		at, err := time.Parse(time.RFC3339, o.TS)
		return err == nil && !at.Before(ended.Truncate(time.Second))
	}
	for _, x := range runs {
		if x.stageRun() || x.Project != r.Project || x.Status != "done" || x.Branch != r.Branch && (x.Branch != "" || x.Cwd != r.Cwd) {
			continue
		}
		o := outcomes[x.RunID]
		if x.Dismissed || x.Unlanded > 0 || rows[x.RunID].Branch != "" || o.State == "landed" && since(o) {
			return Row{Quiet: "the row of " + cmp.Or(x.Label, short(x.RunID)) + " has the landing of " + r.Branch}
		}
	}
	var stop *Outcome
	for _, o := range outcomes {
		if o.Project == r.Project && o.Branch == r.Branch && o.State == "needs" && since(o) && (stop == nil || o.TS > stop.TS) {
			stop = &o
		}
	}
	return Row{Stop: stop}
}

// laterRun reports whether a run after r, none of the stage's, worked on its branch. runs is newest first.
func laterRun(runs []Run, r Run, branch string) bool {
	for _, x := range runs {
		if x.RunID == r.RunID {
			break
		}
		if x.Project == r.Project && (x.Branch == branch || x.Cwd == r.Cwd) && !strings.HasPrefix(x.Label, "land-") {
			return true
		}
	}
	return false
}

// Find is the finished run of a Land tap, on the branch the stage knows when a repair rewrote its commits.
func (s Store) Find(d Deps, runID string) (Run, Project, error) {
	r, p, err := Find(d, runID)
	if err != nil && !errors.Is(err, ErrNothing) {
		return r, p, err
	}
	runs, rerr := d.Finished()
	if rerr != nil {
		return r, p, rerr
	}
	rows, rerr := s.Rows([]Project{p}, runs)
	if rerr != nil {
		return r, p, rerr
	}
	if row := rows[runID]; row.Branch != "" {
		r.Branch, r.Main, r.Cwd, r.Unlanded = row.Branch, row.Main, row.Cwd, len(row.Commits)
		return r, p, nil
	}
	return r, p, err
}
