package work

import (
	"testing"

	"crow-core/contract"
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
	r["land"] = map[string]any{"state": "needs", "step": "check", "reason": "failed: pytest", "auto": true}
	if w = buildOne(t, feed(), "run:r1"); w.State != "needs" || w.Why != "Landing stopped at the checks: failed: pytest" {
		t.Fatalf("stopped: %+v", w)
	}
	r["land"] = map[string]any{"state": "landed", "auto": true, "branch": "item-1", "main": "main", "commits": 2.0, "check": "bin/crow-check", "commit": "0123456789ab"}
	if w = buildOne(t, feed(), "run:r1"); w.State != "done" || w.Why != "run done, 2 commits from item-1 landed by themselves on main as 01234567, check green (bin/crow-check)" {
		t.Fatalf("landed: %+v", w)
	}
}
