package work

import (
	"testing"

	"crow-core/contract"
	landpkg "crow-core/internal/land"
)

func buildOne(t *testing.T, in Input, id string) contract.WorkItem {
	t.Helper()
	in.Projects, in.Now = testRegistry, now
	for _, it := range Build(in) {
		if it.ID == id {
			return it
		}
	}
	t.Fatalf("%s is not in the feed", id)
	return contract.WorkItem{}
}

// item_552: a run that lands by itself is no ask, and its done row says what landed.
func TestAutoLandRows(t *testing.T) {
	r := finishedRun("r1", "cr-0w", shipBlock("item-1", 0, 2, "a1 two", "a0 one"))
	feed := func() Input { return Input{Dispatch: map[string]any{"finished": []any{r}}} }

	in := feed()
	in.AutoLand = map[string]string{"r1": "after a review and the check"}
	w := buildOne(t, in, "run:r1")
	if w.State != "queued" || w.Why != "2 commits on item-1 will land by themselves after a review and the check" ||
		w.Land == nil || w.Land.State != "queued" || !w.Land.Auto {
		t.Fatalf("waiting: %+v land %+v", w, w.Land)
	}
	if w = buildOne(t, feed(), "run:r1"); w.State != "needs" || w.Land == nil || w.Land.Auto {
		t.Fatalf("not automatic: %+v", w)
	}
	ship := r["shipping"].(map[string]any)
	ship["unclear"] = "the worktree of item-1 is gone"
	in.AutoLand["r1"] = "after the repair of its branch, under way, and the check"
	if w = buildOne(t, in, "run:r1"); w.State != "queued" || w.Land == nil || w.Land.State != "queued" {
		t.Fatalf("unclear during its repair: %+v land %+v", w, w.Land)
	}
	if w = buildOne(t, feed(), "run:r1"); w.State != "needs" || w.Land == nil || w.Land.State != "unclear" {
		t.Fatalf("unclear: %+v land %+v", w, w.Land)
	}
	delete(ship, "unclear")
	r["land"] = map[string]any{"state": "needs", "step": "check", "reason": "failed: pytest", "auto": true}
	if w = buildOne(t, feed(), "run:r1"); w.State != "needs" || w.Why != "Landing stopped at the checks: failed: pytest" {
		t.Fatalf("stopped: %+v", w)
	}
	r["land"] = map[string]any{"state": "landed", "auto": true, "branch": "item-1", "main": "main", "commits": 2.0, "check": "bin/crow-check", "commit": "0123456789ab"}
	if w = buildOne(t, feed(), "run:r1"); w.State != "done" || w.Why != "run done, 2 commits from item-1 landed by themselves on main as 01234567, check green (bin/crow-check)" {
		t.Fatalf("landed: %+v", w)
	}
}

// A finished repair run of the land stage asks nothing while the run it repaired does.
func TestRepairRunRow(t *testing.T) {
	r := finishedRun("fix", "cr-0w", shipBlock("item-1", 0, 1, "a1 fix"))
	in := Input{Dispatch: map[string]any{"finished": []any{r}}}
	in.LandRows = map[string]landpkg.Row{"fix": {Quiet: "the row of build has the landing of item-1"}}
	if w := buildOne(t, in, "run:fix"); w.State != "done" || w.Land != nil || w.Why != "run done, the row of build has the landing of item-1" {
		t.Fatalf("%+v", w)
	}
	in.LandRows = map[string]landpkg.Row{"fix": {Stop: &landpkg.Outcome{State: "needs", Step: "review", Reason: "blocked again after the repair"}}}
	if w := buildOne(t, in, "run:fix"); w.State != "needs" || w.Land == nil || w.Land.State != "stopped" || w.Why != "Landing stopped at the review: blocked again after the repair" {
		t.Fatalf("%+v land %+v", w, w.Land)
	}
}

// A run whose commits its repair rewrote has no shipping block: the row comes from the land stage.
func TestRewrittenRunRow(t *testing.T) {
	r := finishedRun("r1", "cr-0w", nil)
	delete(r, "shipping")
	in := Input{Dispatch: map[string]any{"finished": []any{r}}, LandRows: map[string]landpkg.Row{
		"r1": {Branch: "item-1", Main: "main", Cwd: "/wt/item-1", Commits: []string{"a1 other subject"}}}}
	in.AutoLand = map[string]string{"r1": "once main is pushed: 1 commit"}
	if w := buildOne(t, in, "run:r1"); w.State != "queued" || w.Land == nil || !w.Land.Auto || w.Why != "1 commit on item-1 will land by itself once main is pushed: 1 commit" {
		t.Fatalf("waiting: %+v land %+v", w, w.Land)
	}
	in.AutoLand = nil
	r["land"] = map[string]any{"state": "needs", "step": "check", "reason": "failed: pytest", "auto": true}
	w := buildOne(t, in, "run:r1")
	if w.State != "needs" || w.Why != "Landing stopped at the checks: failed: pytest" || w.Land == nil || w.Land.Step != "check" ||
		w.Land.Branch != "item-1" || w.Land.Cwd != "/wt/item-1" || len(w.Land.Commits) != 1 {
		t.Fatalf("stopped: %+v land %+v", w, w.Land)
	}
}
