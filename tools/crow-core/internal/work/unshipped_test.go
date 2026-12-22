package work

import (
	"testing"

	"crow-core/contract"
)

// A run that ended done with commits off its remote or off main waits on the owner with a
// Push; pushed or kept local it is done again; a work repo's main gets no Push (item_391).
func TestUnshippedRuns(t *testing.T) {
	ship := func(branch string, unpushed, unlanded int, toPush ...any) map[string]any {
		return map[string]any{"branch": branch, "main": "main", "remote": "origin",
			"unpushed": float64(unpushed), "unlanded": float64(unlanded), "to_push": toPush}
	}
	run := func(id, project string, s map[string]any, extra ...string) any {
		r := map[string]any{"run_id": id, "status": "done", "project": project, "label": id,
			"ended_at": "2026-11-13T11:00:00Z", "shipping": s}
		for _, k := range extra {
			r[k] = true
		}
		return r
	}
	landed := func(id string, s, land map[string]any) any {
		r := run(id, "cr-0w", s).(map[string]any)
		r["land"] = land
		return r
	}
	in := Input{
		Projects: map[string]any{"projects": []any{
			map[string]any{"name": "cr-0w", "scope": "personal"},
			map[string]any{"name": "lambda", "scope": "work"},
		}},
		Dispatch: map[string]any{"finished": []any{
			run("r1", "cr-0w", ship("main", 2, 0, "a1 fix two", "a0 fix one", "z9 other session")),
			run("r2", "cr-0w", ship("main", 0, 0)),
			run("r3", "cr-0w", ship("main", 2, 0, "a1 fix two"), "dismissed"),
			run("r4", "lambda", ship("main", 1, 0, "b1 hotfix")),
			run("r5", "lambda", ship("feat-x", 1, 1, "c1 feature")),
			run("r6", "cr-0w", ship("item-220", 0, 3)),
			run("r7", "cr-0w", nil),
			landed("r8", ship("item-275", 0, 0), map[string]any{"state": "landed", "commit": "0123456789ab", "main": "main"}),
			landed("r9", ship("item-276", 1, 2), map[string]any{"state": "needs", "step": "rebase", "reason": "conflict in a.txt"}),
		}},
		Now: now,
	}
	got := map[string]contract.WorkItem{}
	for _, it := range Build(in) {
		got[it.ID] = it
	}
	want := map[string][2]string{
		"run:r1": {"needs", "2 commits not pushed (main)"},
		"run:r2": {"done", "run done"},
		"run:r3": {"done", "run done, 2 commits kept local"},
		"run:r4": {"needs", "1 commit not pushed on main: the push needs an MR branch"},
		"run:r5": {"needs", "1 commit on feat-x, not on main"},
		"run:r6": {"needs", "3 commits on item-220, not on main"},
		"run:r7": {"done", "run done"},
		"run:r8": {"done", "run done, landed on main as 01234567"},
		"run:r9": {"needs", "land stopped at rebase: conflict in a.txt"},
	}
	for id, w := range want {
		if g := got[id]; g.State != w[0] || g.Why != w[1] {
			t.Errorf("%s: %s %q, want %s %q", id, g.State, g.Why, w[0], w[1])
		}
	}
	p := got["run:r1"].Push
	if p == nil || !p.Allowed || p.Remote != "origin" || p.Branch != "main" || p.Unpushed != 2 || len(p.Commits) != 3 {
		t.Errorf("r1 push = %+v, want origin main, 2 own, 3 to send, allowed", p)
	}
	if p := got["run:r4"].Push; p == nil || p.Allowed {
		t.Errorf("r4 push = %+v, want present and not allowed", p)
	}
	if p := got["run:r5"].Push; p == nil || !p.Allowed {
		t.Errorf("r5 push = %+v, want allowed on a work branch", p)
	}
	for _, id := range []string{"run:r2", "run:r3", "run:r6"} {
		if got[id].Push != nil {
			t.Errorf("%s: push %+v, want none", id, got[id].Push)
		}
	}
	if w := got["run:r1"].WaitS; w == nil || *w != 3600 {
		t.Errorf("r1 wait = %v, want 3600s since it ended", w)
	}
}
