package work

import (
	"testing"

	"crow-core/contract"
)

// cut is a mission and its one run, ended on cause, as the core and crow-runs report them.
func cut(id, state, cause, over string) (contract.Mission, map[string]any) {
	ended := "2026-11-13T11:00:00Z"
	m := contract.Mission{ID: id, Kind: "research", Project: "demo", State: state, Updated: ended, Budget: contract.Budget{BudgetUSD: 5},
		Runs: []contract.Run{{Run: "r-" + id, Mission: id, Version: 1, Cold: true, Started: "2026-11-13T10:00:00Z", Ended: &ended, Cause: &cause, OverBudget: over}}}
	status := map[string]string{"timeout": "stuck", "error": "failed"}[cause]
	if status == "" {
		status = cause
	}
	return m, map[string]any{"run_id": "r-" + id, "project": "demo", "status": status, "ended_at": ended, "mission": id}
}

// item_486: a budget end with its report is done, over budget; without one it is paused;
// an error and a timeout still fail.
func TestBudgetEndStates(t *testing.T) {
	over := "over budget $5.02 of $5"
	var in Input
	in.Now = now
	var finished []any
	add := func(m contract.Mission, r map[string]any) {
		in.Missions = append(in.Missions, m)
		finished = append(finished, r)
	}
	delivered, run := cut("delivered", "done", "budget", over)
	delivered.Version = 1
	add(delivered, run)
	add(cut("cut", "waiting", "budget", ""))
	add(cut("asks", "waiting", "budget", ""))
	add(cut("broke", "failed", "error", ""))
	add(cut("stuck", "failed", "timeout", ""))
	add(cut("cancelled", "cancelled", "budget", ""))
	for _, st := range []string{"budget", "failed", "stuck"} {
		finished = append(finished, map[string]any{"run_id": "plain-" + st, "project": "demo", "status": st, "ended_at": "2026-11-13T11:00:00Z"})
	}
	finished = append(finished, map[string]any{"run_id": "dismissed", "project": "demo", "status": "budget", "ended_at": "2026-11-13T11:00:00Z", "dismissed": true})
	in.Dispatch = map[string]any{"finished": finished}
	in.Inbox = []contract.InboxItem{{ID: "asks/q1", Mission: "asks", Type: "question", State: "open", Created: "2026-11-13T10:30:00Z"}}

	got := byID(Build(in))
	want := map[string][3]string{
		"mission:delivered": {"done", "report v1", over},
		"mission:cut":       {"paused", "paused: budget", ""},
		"mission:asks":      {"needs", "question", ""},
		"mission:broke":     {"failed", "error", ""},
		"mission:stuck":     {"failed", "timeout", ""},
		"mission:cancelled": {"done", "run budget", ""},
		"run:plain-budget":  {"paused", "paused: budget", ""},
		"run:plain-failed":  {"failed", "run failed", ""},
		"run:plain-stuck":   {"failed", "run stuck", ""},
		"run:dismissed":     {"done", "run budget, dismissed", ""},
	}
	for id, w := range want {
		if g := got[id]; g.State != w[0] || g.Why != w[1] || g.OverBudget != w[2] {
			t.Errorf("%s = %s %q %q, want %q", id, g.State, g.Why, g.OverBudget, w)
		}
	}
	for id, st := range map[string]string{"delivered": "done", "cut": "paused", "cancelled": "done"} {
		if as := got["mission:"+id].Attempts; len(as) != 1 || as[0].State != st {
			t.Errorf("%s attempts = %+v, want one %s", id, as, st)
		}
	}
	if a := got["mission:delivered"].Attempts[0]; a.OverBudget != over {
		t.Errorf("attempt = %+v", a)
	}
}

// A linked mission takes the pause of its run until newer work exists.
func TestLinkedMissionTakesTheBudgetPause(t *testing.T) {
	run := map[string]any{"run_id": "r1", "project": "demo", "status": "budget", "ended_at": "2026-11-13T10:00:00Z", "mission": linkedID}
	in := linkedInput(nil, []any{run}, nil, nil)
	if g := byID(Build(in))["mission:"+linkedID]; g.State != "paused" || g.Why != "run: paused: budget" {
		t.Errorf("paused = %s %q", g.State, g.Why)
	}
	newer := map[string]any{"run_id": "r2", "project": "demo", "status": "done", "ended_at": "2026-11-13T11:00:00Z", "mission": linkedID}
	in = linkedInput(nil, []any{run, newer}, nil, nil)
	if g := byID(Build(in))["mission:"+linkedID]; g.State != "done" {
		t.Errorf("after newer work = %s %q", g.State, g.Why)
	}
}
