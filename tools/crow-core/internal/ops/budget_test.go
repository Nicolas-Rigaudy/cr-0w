package ops

import (
	"path/filepath"
	"testing"

	"crow-core/contract"
)

// item_486: a budget end carries its label and never reads failed or stuck; the ends that
// broke keep their state.
func TestBudgetEndLane(t *testing.T) {
	budget, over := "budget", "over budget $5.02 of $5"
	mission := func(state, text string) []contract.Mission {
		return []contract.Mission{{ID: "m", State: state, Runs: []contract.Run{{Run: "r2", Cause: &budget, OverBudget: text}}}}
	}
	for _, c := range []struct {
		name, status, extra string
		missions            []contract.Mission
		state, span, end    string
		stuck, failed       int
	}{
		{"delivered", "budget", "", mission("done", over), "done", "done", over, 0, 0},
		{"cut", "budget", "", mission("waiting", ""), "paused", "done", contract.PausedBudget, 0, 0},
		{"no mission", "budget", "", nil, "paused", "done", contract.PausedBudget, 0, 0},
		{"dismissed", "budget", `, "dismissed": true`, nil, "done", "done", "", 0, 0},
		{"failed", "failed", "", nil, "failed", "failed", "", 0, 1},
		{"stuck", "stuck", "", nil, "stuck", "stuck", "", 1, 0},
	} {
		in := input(t, "2026-11-09")
		in.Missions = c.missions
		in.Dispatch = decode(t, `{"finished": [{"run_id": "r2", "status": "`+c.status+`", "ended_at": "2026-11-09T03:30:00+01:00"`+c.extra+`}]}`)
		o := Build(in)
		var l contract.OpsLane
		for _, x := range o.Lanes {
			for _, k := range x.Keys {
				if k == "r2" {
					l = x
				}
			}
		}
		if len(l.Spans) == 0 {
			t.Fatalf("%s: no lane for r2 in %+v", c.name, o.Lanes)
		}
		if s := l.Spans[len(l.Spans)-1].State; l.State != c.state || s != c.span || l.End != c.end {
			t.Errorf("%s: state %q span %q end %q, want %q %q %q", c.name, l.State, s, l.End, c.state, c.span, c.end)
		}
		stuck, failed := 0, 0
		for _, x := range o.Totals {
			if x.By == "project" {
				stuck, failed = stuck+x.Stuck, failed+x.Failed
			}
		}
		if stuck != c.stuck || failed != c.failed {
			t.Errorf("%s: %d stuck %d failed, want %d %d", c.name, stuck, failed, c.stuck, c.failed)
		}
	}
}

// A live lane that ends paused by its budget logs done, not stuck.
func TestBudgetPauseLogsDone(t *testing.T) {
	l := &Log{Path: filepath.Join(t.TempDir(), "log.jsonl"), MaxBytes: 1 << 20}
	x := contract.OpsLane{ID: "r", State: "working"}
	if err := l.Observe(now, []contract.OpsLane{x}); err != nil {
		t.Fatal(err)
	}
	x.State, x.End = "paused", contract.PausedBudget
	if err := l.Observe(now.Add(Bucket), []contract.OpsLane{x}); err != nil {
		t.Fatal(err)
	}
	lines, err := ReadLog(l.Path)
	if err != nil || len(lines) != 2 || lines[1].State != "done" {
		t.Fatalf("%v %+v", err, lines)
	}
}
