package hubfeed

import (
	"strings"
	"testing"
)

// A run that ended with commits off its remote says so in its notice, with the Desk action (item_391).
func TestRunFinishedNamesUnshippedCommits(t *testing.T) {
	cases := []struct {
		data map[string]any
		want string
	}{
		{map[string]any{"unpushed": 2.0, "unlanded": 0.0, "branch": "main"}, "cr-0w: fix finished done, 2 commits not pushed: Push or Keep local in Desk (run r1)."},
		{map[string]any{"unpushed": 0.0, "unlanded": 1.0, "branch": "item-220", "main": "main"}, "cr-0w: fix finished done, 1 commit on item-220, not on main (run r1)."},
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
