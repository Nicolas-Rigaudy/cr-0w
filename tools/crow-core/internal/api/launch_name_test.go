package api

import "testing"

func TestLaunchName(t *testing.T) {
	for _, c := range []struct {
		argv []string
		want string
	}{
		{[]string{"crow", "handoff", "shop", "--task", "fix the cart"}, "fix the cart"},
		{[]string{"py", "crow-runs", "dispatch", "shop", "units", "--logics", "item_494_one_unit_per_mission", "--json"}, "one unit per mission (item 494)"},
		{[]string{"py", "crow-runs", "dispatch", "shop", "item-7-rebase", "--logics", "item_7"}, "item 7 rebase"},
		{[]string{"py", "crow-runs", "dispatch", "shop", "fix-ci-price", "--json"}, "fix ci price"},
		{[]string{"crow", "term"}, ""},
	} {
		if got := launchName(c.argv); got != c.want {
			t.Errorf("%v = %q, want %q", c.argv, got, c.want)
		}
	}
}
