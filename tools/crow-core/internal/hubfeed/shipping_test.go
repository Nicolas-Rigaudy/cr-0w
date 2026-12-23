package hubfeed

import (
	"strings"
	"testing"
)

// A run that ended with commits off its remote says so in its notice, with the Desk action
// (item_391) named as on its button (item_499).
func TestRunFinishedNamesUnshippedCommits(t *testing.T) {
	cases := []struct {
		data map[string]any
		want string
	}{
		{map[string]any{"unpushed": 2.0, "unlanded": 0.0, "branch": "main"}, "cr-0w: fix finished done, 2 commits not pushed: Push or Keep local in Desk (run r1)."},
		{map[string]any{"unpushed": 0.0, "unlanded": 1.0, "branch": "item-220", "main": "main"}, "cr-0w: fix finished done, 1 commit pushed on item-220, no MR yet: Open MR in Desk (run r1)."},
		{map[string]any{"scope": "personal", "unpushed": 0.0, "unlanded": 3.0, "branch": "item-220"}, "cr-0w: fix finished done, ready to land: 3 commits on item-220: Land on main or Keep on branch in Desk (run r1)."},
		{map[string]any{"scope": "personal", "unpushed": 2.0, "unlanded": 0.0, "branch": "main"}, "cr-0w: fix finished done, ready to land: 2 commits on main: Land on main or Keep on branch in Desk (run r1)."},
		{map[string]any{"scope": "personal", "unpushed": 0.0, "unlanded": 3.0, "branch": "item-220", "land": "auto"}, "cr-0w: fix finished done, 3 commits on item-220 will land after a review and the check: Keep on branch in Desk stops it (run r1)."},
		{map[string]any{"scope": "work", "unpushed": 1.0, "unlanded": 1.0, "branch": "feat-x"}, "cr-0w: fix finished done, 1 commit not pushed: Push or Keep local in Desk (run r1)."},
		{map[string]any{}, "cr-0w: fix finished done (run r1)."},
	}
	for _, c := range cases {
		d := map[string]any{"run_id": "r1", "project": "cr-0w", "label": "fix"}
		for k, v := range c.data {
			d[k] = v
		}
		e, ok := fromRun(runEvent{Type: "run.done", Data: d})
		if !ok || !strings.HasPrefix(e.Text, c.want) {
			t.Errorf("text = %q, want prefix %q", e.Text, c.want)
		}
	}
}
