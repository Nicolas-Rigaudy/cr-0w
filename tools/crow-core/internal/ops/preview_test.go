package ops

import (
	"testing"
	"time"

	"crow-core/contract"
)

// dispatched is the dispatch section with one live run per account named.
func dispatched(accounts ...string) map[string]any {
	agents := []any{map[string]any{"kind": "session", "account": "main"}} // takes no run slot
	for i, a := range accounts {
		agents = append(agents, map[string]any{"kind": "run", "account": a, "label": "auto", "run_id": string(rune('a' + i))})
	}
	return map[string]any{"agents": agents}
}

func previewIn(l map[string]RunLimit, targets ...string) Input {
	return Input{Now: planNow, MaxRuns: 4,
		Projects: map[string]any{"projects": []any{map[string]any{"name": "p", "scope": "personal"}}},
		Plan: Plan{Scopes: map[string]PlanScope{"personal": {Account: targets[0], Targets: targets}}, Limits: l,
			Resets: map[string]time.Time{"main": planAt(3, 30)}}}
}

var twoSlots = RunLimit{Slots: 2, Named: 2, Fit: -1}

func TestPreviewCountsBackgroundRuns(t *testing.T) {
	in := previewIn(map[string]RunLimit{"main": twoSlots}, "main")
	in.Dispatch = dispatched("main")
	if e := Preview(in, Candidate{Project: "p"}); !e.Start.Equal(planNow) || e.Note != "now" {
		t.Fatalf("one slot free = %+v", e)
	}
	in.Dispatch = dispatched("main", "main")
	if e := Preview(in, Candidate{Project: "p"}); !e.Start.IsZero() || e.Account != "main" || e.Note != "when a run on main ends" {
		t.Fatalf("slots full = %+v", e)
	}
	if e := Preview(in, Candidate{Project: "p", Now: true}); !e.Start.Equal(planNow) || e.Note != "past a limit: main has 2 of 2 run slots busy" {
		t.Fatalf("now = %+v", e)
	}
	// Another account the pick may use has room.
	in.Plan = previewIn(map[string]RunLimit{"main": twoSlots, "spare": twoSlots}, "main", "spare").Plan
	for _, now := range []bool{false, true} {
		if e := Preview(in, Candidate{Project: "p", Now: now}); e.Account != "spare" || !e.Start.Equal(planNow) {
			t.Fatalf("spare, now %v = %+v", now, e)
		}
	}
	if e := Preview(in, Candidate{Project: "p", Account: "main"}); e.Account != "main" || !e.Start.IsZero() {
		t.Fatalf("named main = %+v", e)
	}
}

// A mission run is one run, listed by the dispatch section or not yet.
func TestPreviewCountsAMissionRunOnce(t *testing.T) {
	in := previewIn(map[string]RunLimit{"main": twoSlots}, "main")
	in.Missions = []contract.Mission{running("x", planNow.Add(-50*time.Minute), 60)}
	in.Dispatch = map[string]any{"agents": []any{map[string]any{"kind": "run", "account": "main", "run_id": "r-x"}}}
	if e := Preview(in, Candidate{Project: "p"}); !e.Start.Equal(planNow) {
		t.Fatalf("listed = %+v", e)
	}
	in.Dispatch = dispatched("main")
	if e := Preview(in, Candidate{Project: "p"}); !e.Start.Equal(planAt(0, 50)) || e.Note != "after x (~00:50)" {
		t.Fatalf("not listed yet = %+v", e)
	}
	// Past its budget and still going: nobody knows when it ends.
	in.Missions[0].Budget.TimeMin = 30
	if e := Preview(in, Candidate{Project: "p"}); !e.Start.IsZero() {
		t.Fatalf("over budget = %+v", e)
	}
}

func TestPreviewWaitsBehindQueuedStarts(t *testing.T) {
	in := previewIn(map[string]RunLimit{"main": twoSlots}, "main")
	in.Ahead = []Launch{{ID: "a", Project: "p"}}
	if e := Preview(in, Candidate{Project: "p"}); !e.Start.Equal(planNow) {
		t.Fatalf("one ahead = %+v", e)
	}
	in.Ahead = append(in.Ahead, Launch{ID: "b", Project: "p", Account: "main"})
	if e := Preview(in, Candidate{Project: "p"}); !e.Start.IsZero() {
		t.Fatalf("two ahead = %+v", e)
	}
	if e := Preview(in, Candidate{Project: "p", Now: true}); !e.Start.Equal(planNow) || e.Note != "started now" {
		t.Fatalf("now passes the queue = %+v", e)
	}
}

func TestPreviewWindowLimits(t *testing.T) {
	why := "main is at 80% of its 5h window (max 75%)"
	in := previewIn(map[string]RunLimit{"main": {Slots: 2, Named: 2, Window: why, Fit: -1}}, "main")
	if e := Preview(in, Candidate{Project: "p"}); !e.Start.Equal(planAt(3, 30)) || e.Note != "03:30 reset" {
		t.Fatalf("next = %+v", e)
	}
	if e := Preview(in, Candidate{Project: "p", Now: true}); !e.Start.Equal(planNow) || e.Note != "past a limit: "+why {
		t.Fatalf("now = %+v", e)
	}
	// The window pays one run and one is going.
	in.Plan.Limits["main"] = RunLimit{Slots: 2, Named: 2, Fit: 1}
	in.Dispatch = dispatched("main")
	if e := Preview(in, Candidate{Project: "p"}); !e.Start.Equal(planAt(3, 30)) {
		t.Fatalf("no room = %+v", e)
	}
	// An account out of quota: now waits too.
	in.Plan.Scopes["personal"] = PlanScope{Waits: []PlanWait{{Name: "main", Why: "out", Policy: "use", FreeAt: planAt(3, 30)}}}
	if e := Preview(in, Candidate{Project: "p", Now: true}); !e.Start.Equal(planAt(3, 30)) {
		t.Fatalf("now, out of quota = %+v", e)
	}
}

func TestReadPlanLimits(t *testing.T) {
	p := ReadPlan(map[string]any{
		"scopes": map[string]any{"personal": map[string]any{"account": "main", "targets": []any{"main", "spare"}}},
		"limits": map[string]any{"main": map[string]any{"slots": 0.0, "slots_named": 2.0, "window": nil, "runs_fit": nil},
			"spare": map[string]any{"slots": 1.0, "slots_named": 1.0, "window": "full", "runs_fit": 0.0}}})
	if len(p.Scopes["personal"].Targets) != 2 || p.Limits["main"] != (RunLimit{Named: 2, Fit: -1}) || p.Limits["spare"] != (RunLimit{Slots: 1, Named: 1, Window: "full"}) {
		t.Fatalf("plan = %+v", p)
	}
}
