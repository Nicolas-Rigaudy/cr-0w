package work

import (
	"fmt"
	"testing"

	"crow-core/contract"
)

func shipBlock(branch string, unpushed, unlanded int, toPush ...any) map[string]any {
	return map[string]any{"branch": branch, "main": "main", "remote": "origin",
		"unpushed": float64(unpushed), "unlanded": float64(unlanded), "to_push": toPush}
}

func finishedRun(id, project string, s map[string]any, extra ...string) map[string]any {
	r := map[string]any{"run_id": id, "status": "done", "project": project, "label": id,
		"ended_at": "2026-11-13T11:00:00Z", "shipping": s, "cwd": "/wt/" + id}
	for _, k := range extra {
		r[k] = true
	}
	return r
}

var testRegistry = map[string]any{"projects": []any{
	map[string]any{"name": "cr-0w", "scope": "personal"},
	map[string]any{"name": "lambda", "scope": "work"},
}}

// A finished run with commits off main asks once (item_499): a personal run offers Land on
// main, pushed or not; a work run offers Push, then Open MR, then is done once its MR exists.
func TestUnshippedRuns(t *testing.T) {
	landed := func(id string, s, land map[string]any) any {
		r := finishedRun(id, "cr-0w", s)
		r["land"] = land
		return r
	}
	in := Input{
		Projects: testRegistry,
		Dispatch: map[string]any{"finished": []any{
			finishedRun("r1", "cr-0w", shipBlock("main", 2, 0, "a1 fix two", "a0 fix one", "z9 other session")),
			finishedRun("r2", "cr-0w", shipBlock("main", 0, 0)),
			finishedRun("r3", "cr-0w", shipBlock("main", 2, 0, "a1 fix two"), "dismissed"),
			finishedRun("r4", "lambda", shipBlock("main", 1, 0, "b1 hotfix")),
			finishedRun("r5", "lambda", shipBlock("feat-x", 1, 1, "c1 feature")),
			finishedRun("r6", "cr-0w", shipBlock("item-220", 0, 3)),
			finishedRun("r7", "cr-0w", nil),
			landed("r8", shipBlock("item-275", 0, 2), map[string]any{"state": "landed", "commit": "0123456789ab", "main": "main"}),
			landed("r9", shipBlock("item-276", 1, 2), map[string]any{"state": "needs", "step": "rebase", "reason": "conflict in a.txt"}),
			finishedRun("r10", "lambda", shipBlock("feat-y", 0, 2)),
			finishedRun("r11", "lambda", shipBlock("feat-z", 0, 1)),
		}},
		MRs: map[string]any{"mrs": []any{map[string]any{"project": "lambda", "branch": "feat-z"}}},
		Now: now,
	}
	got := map[string]contract.WorkItem{}
	for _, it := range Build(in) {
		got[it.ID] = it
	}
	want := map[string][2]string{
		"run:r1":  {"needs", "Ready to land: 2 commits on main"},
		"run:r2":  {"done", "run done"},
		"run:r3":  {"done", "run done, 2 commits kept on main"},
		"run:r4":  {"needs", "1 commit on main: open an MR from a branch"},
		"run:r5":  {"needs", "1 commit not pushed (feat-x)"},
		"run:r6":  {"needs", "Ready to land: 3 commits on item-220"},
		"run:r7":  {"done", "run done"},
		"run:r8":  {"done", "run done, landed on main as 01234567"},
		"run:r9":  {"needs", "Landing stopped at the rebase on main: conflict in a.txt"},
		"run:r10": {"needs", "2 commits pushed on feat-y, no MR yet"},
		"run:r11": {"done", "run done, MR open for feat-z"},
	}
	for id, w := range want {
		if g := got[id]; g.State != w[0] || g.Why != w[1] {
			t.Errorf("%s: %s %q, want %s %q", id, g.State, g.Why, w[0], w[1])
		}
	}
	// One ask: a personal run offers Land, never a separate Push of its branch.
	for _, id := range []string{"run:r1", "run:r6", "run:r9"} {
		g := got[id]
		if g.Land == nil || g.Push != nil || g.OpenMR != nil {
			t.Errorf("%s: land %+v push %+v open_mr %+v, want land only", id, g.Land, g.Push, g.OpenMR)
		}
	}
	if l := got["run:r1"].Land; l == nil || l.Count != 2 || len(l.Commits) != 3 || l.Cwd != "/wt/r1" || l.State != "" {
		t.Errorf("r1 land = %+v, want 2 own, 3 reaching main, ready", l)
	}
	if l := got["run:r9"].Land; l == nil || l.State != "stopped" || l.Step != "rebase" || l.Reason != "conflict in a.txt" {
		t.Errorf("r9 land = %+v, want stopped at rebase", l)
	}
	if p := got["run:r5"].Push; p == nil || !p.Allowed || p.Scope != "work" || got["run:r5"].OpenMR != nil {
		t.Errorf("r5 push = %+v, want an allowed push and no MR ask yet", p)
	}
	for _, id := range []string{"run:r4", "run:r10"} {
		if got[id].OpenMR == nil || got[id].Push != nil || got[id].Land != nil {
			t.Errorf("%s: want Open MR only, got %+v", id, got[id])
		}
	}
	if w := got["run:r1"].WaitS; w == nil || *w != 3600 {
		t.Errorf("r1 wait = %v, want 3600s since it ended", w)
	}
}

// A resumed run shares the branch of the attempt it continues: one landing ask, on the last run.
// An attempt on another branch, or whose successor left the list, keeps its own ask.
func TestSupersededAttemptAsksOnce(t *testing.T) {
	run := func(id, status, branch, by string) any {
		r := finishedRun(id, "cr-0w", shipBlock(branch, 0, 2))
		r["status"], r["branch"], r["cwd"], r["superseded_by"] = status, branch, "/wt/"+branch, by
		return r
	}
	got := map[string]contract.WorkItem{}
	for _, it := range Build(Input{Projects: testRegistry, Now: now, Dispatch: map[string]any{"finished": []any{
		run("cut", "limit", "item-486", "resumed"), run("first", "done", "item-486", "resumed"), run("resumed", "done", "item-486", ""),
		run("other", "limit", "item-487", "resumed"), run("orphan", "limit", "item-488", "gone"),
	}}}) {
		got[it.ID] = it
	}
	for id, w := range map[string][2]string{
		"run:cut":     {"done", "run limit, superseded by resumed"},
		"run:first":   {"done", "run done, superseded by resumed"},
		"run:resumed": {"needs", "Ready to land: 2 commits on item-486"},
		"run:other":   {"needs", "Ready to land: 2 commits on item-487"},
		"run:orphan":  {"needs", "Ready to land: 2 commits on item-488"},
	} {
		if g := got[id]; g.State != w[0] || g.Why != w[1] || (g.Land != nil) != (w[0] == "needs") {
			t.Errorf("%s: %s %q land %v, want %s %q", id, g.State, g.Why, g.Land, w[0], w[1])
		}
	}
}

// Every state a finished run can take (AC6, item_499): status, scope, branch, push and land
// state, dismissal and MR. A needs row with no resolving action fails.
func TestFinishedRunNeedsAreResolvable(t *testing.T) {
	var finished []any
	var mrs []any
	n := 0
	for _, status := range []string{"done", "failed", "stopped", "budget", "stuck", "lost"} {
		for _, project := range []string{"cr-0w", "lambda", "unknown"} {
			for _, branch := range []string{"main", "feat"} {
				for _, unpushed := range []int{0, 2} {
					for _, unlanded := range []int{0, 1} {
						for _, land := range []string{"", "landed", "needs"} {
							for _, extra := range []string{"", "dismissed", "mr", "noship"} {
								n++
								id := fmt.Sprintf("r%d", n)
								br := fmt.Sprintf("%s-%d", branch, n)
								if branch == "main" {
									br = "main"
								}
								s := shipBlock(br, unpushed, unlanded, "a1 x")
								if extra == "noship" {
									s = nil
								}
								r := finishedRun(id, project, s)
								r["status"] = status
								if extra == "dismissed" {
									r["dismissed"] = true
								}
								if extra == "mr" {
									mrs = append(mrs, map[string]any{"project": project, "branch": br})
								}
								if land != "" {
									r["land"] = map[string]any{"state": land, "step": "check", "reason": "red", "commit": "abc"}
								}
								finished = append(finished, r)
							}
						}
					}
				}
			}
		}
	}
	items := Build(Input{Projects: testRegistry, Dispatch: map[string]any{"finished": finished},
		MRs: map[string]any{"mrs": mrs}, Now: now})
	needs := 0
	for _, it := range items {
		if it.Kind != contract.WorkRun || it.State != "needs" {
			continue
		}
		needs++
		if !it.Resolvable() {
			t.Errorf("%s (%s): needs %q with no resolving action", it.ID, it.Project, it.Why)
		}
		if it.Land != nil && it.Push != nil {
			t.Errorf("%s: asks twice (land and push)", it.ID)
		}
	}
	if needs == 0 {
		t.Fatal("the walk filed no needs row")
	}
}

// A run whose branch is on main closes however it ended and however it landed (item_545); the
// row names the landing commit. A run with a commit missing from main has no on_main and stays.
func TestRunOnMainCloses(t *testing.T) {
	var finished []any
	want := map[string][2]string{}
	open := map[string]string{"done": "needs", "budget": "paused", "limit": "sleeping", "failed": "failed", "stuck": "failed"}
	for status, state := range open {
		for _, landed := range []bool{true, false} {
			id := fmt.Sprintf("%s-%v", status, landed)
			r := finishedRun(id, "cr-0w", shipBlock("item-1", 0, 1))
			r["status"] = status
			r["land"] = map[string]any{"state": "needs", "step": "rebase", "reason": "conflict"}
			want["run:"+id] = [2]string{state, ""}
			if landed {
				r["shipping"] = nil // its worktree is gone
				r["on_main"] = map[string]any{"main": "main", "commit": "0123456789ab"}
				want["run:"+id] = [2]string{"done", "run " + status + ", landed on main as 01234567"}
			}
			finished = append(finished, r)
		}
	}
	got := map[string]contract.WorkItem{}
	for _, it := range Build(Input{Projects: testRegistry, Now: now, Dispatch: map[string]any{"finished": finished}}) {
		got[it.ID] = it
	}
	for id, w := range want {
		if g := got[id]; g.State != w[0] || (w[1] != "" && (g.Why != w[1] || g.Land != nil)) {
			t.Errorf("%s: %s %q land %v, want %s %q", id, g.State, g.Why, g.Land, w[0], w[1])
		}
	}
}
