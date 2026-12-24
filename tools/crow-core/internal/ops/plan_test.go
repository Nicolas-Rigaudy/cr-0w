package ops

import (
	"testing"
	"time"

	"crow-core/contract"
)

var planNow = time.Date(2026, 12, 16, 0, 40, 0, 0, time.Local)

func planAt(h, m int) time.Time { return time.Date(2026, 12, 16, h, m, 0, 0, time.Local) }

func mission(id, state, created string, timeMin int) contract.Mission {
	return contract.Mission{ID: id, Project: "cr-0w", Scope: "personal", State: state, Goal: id, Created: created,
		Budget: contract.Budget{TimeMin: timeMin}}
}

func running(id string, started time.Time, timeMin int) contract.Mission {
	m := mission(id, "running", "2026-12-15T20:00:00Z", timeMin)
	m.Runs = []contract.Run{{Run: "r-" + id, Account: "main", Started: started.Format(time.RFC3339)}}
	return m
}

var freePlan = Plan{Scopes: map[string]PlanScope{"personal": {Account: "main"}}}

func TestForecastCap(t *testing.T) {
	ms := []contract.Mission{
		running("merge session", planNow.Add(-30*time.Minute), 60), // ends 01:10
		running("docs run", planNow.Add(-10*time.Minute), 0),       // end unknown
		mission("a", "queued", "2026-12-15T21:00:00Z", 30),
		mission("b", "queued", "2026-12-15T22:00:00Z", 30),
	}
	got := Forecast(planNow, 2, ms, freePlan, nil)
	if e := got["a"]; e.Account != "main" || !e.Start.Equal(planAt(1, 10)) || e.Note != "after merge session (~01:10)" {
		t.Fatalf("a = %+v", e)
	}
	// b waits for the next slot: a's slot frees at 01:40, before the run of unknown end.
	if e := got["b"]; !e.Start.Equal(planAt(1, 40)) || e.Note != "after a (~01:40)" {
		t.Fatalf("b = %+v", e)
	}
}

func TestForecastFreeSlotStartsNow(t *testing.T) {
	ms := []contract.Mission{mission("a", "queued", "1", 0), mission("b", "queued", "2", 0), mission("c", "queued", "3", 0)}
	got := Forecast(planNow, 2, ms, freePlan, nil)
	if got["a"].Note != "now" || got["b"].Note != "now" {
		t.Fatalf("a, b = %+v %+v", got["a"], got["b"])
	}
	// c needs a slot from a run with no time budget: its start is unknown.
	if e := got["c"]; !e.Start.IsZero() || e.Note != "after b" || e.Account != "main" {
		t.Fatalf("c = %+v", e)
	}
}

func TestForecastStartedNowSkipsCap(t *testing.T) {
	ms := []contract.Mission{running("x", planNow, 0), running("y", planNow, 0), mission("a", "queued", "1", 0)}
	ms[2].OverCap = true
	if e := Forecast(planNow, 2, ms, freePlan, nil)["a"]; e.Note != "started now" || !e.Start.Equal(planNow) {
		t.Fatalf("a = %+v", e)
	}
}

func TestForecastQuotaReset(t *testing.T) {
	plan := Plan{Scopes: map[string]PlanScope{"personal": {Why: "spare is out", Waits: []PlanWait{
		{Name: "spare", Policy: "use", FreeAt: planAt(3, 30)},
		{Name: "team", Policy: "ask-first", FreeAt: planAt(2, 0)}, // ask-first: never auto
	}}}}
	ms := []contract.Mission{mission("a", "queued", "1", 30), mission("b", "queued", "2", 30)}
	got := Forecast(planNow, 2, ms, plan, nil)
	if e := got["a"]; e.Account != "spare" || !e.Start.Equal(planAt(3, 30)) || e.Note != "03:30 reset" {
		t.Fatalf("a = %+v", e)
	}
	// The tick admits in order: b cannot start before a.
	if e := got["b"]; !e.Start.Equal(planAt(3, 30)) {
		t.Fatalf("b = %+v", e)
	}
}

func TestForecastHeldAccount(t *testing.T) {
	// No account and no known reset: the mission is held with its reason, the next waits for it.
	plan := Plan{Scopes: map[string]PlanScope{"": {Why: "No allowed account is free"}}}
	ms := []contract.Mission{mission("a", "queued", "1", 0), mission("b", "queued", "2", 0)}
	ms[0].Held = "no_allowed_account: spare is out"
	got := Forecast(planNow, 2, ms, plan, nil)
	if e := got["a"]; e.Account != "" || !e.Start.IsZero() || e.Note != "held: no_allowed_account: spare is out" {
		t.Fatalf("a = %+v", e)
	}
	if e := got["b"]; !e.Start.IsZero() || e.Note != "No allowed account is free" {
		t.Fatalf("b = %+v", e)
	}
}

func TestForecastScopeFromRegistry(t *testing.T) {
	plan := Plan{Scopes: map[string]PlanScope{"work": {Account: "main"}, "": {Account: "spare"}}}
	ms := []contract.Mission{mission("a", "queued", "1", 0)}
	ms[0].Project = "shop"
	scope := ScopeOf(map[string]any{"projects": []any{map[string]any{"name": "shop", "scope": "work"}}})
	if e := Forecast(planNow, 2, ms, plan, scope)["a"]; e.Account != "main" {
		t.Fatalf("a = %+v", e)
	}
}

func TestLaunchExpect(t *testing.T) {
	plan := Plan{Resets: map[string]time.Time{"main": planAt(5, 40)}}
	e := LaunchExpect(planNow, Launch{Account: "main", Why: "main is at 80% of its 5h window (max 75%)"}, plan)
	if e.Account != "main" || !e.Start.Equal(planAt(5, 40)) || e.Note != "05:40 reset" {
		t.Fatalf("5h = %+v", e)
	}
	e = LaunchExpect(planNow, Launch{Account: "main", Why: "main has 2 of 2 run slots busy"}, plan)
	if !e.Start.IsZero() || e.Note != "waiting for a run slot on main: starts when a run there ends" {
		t.Fatalf("live = %+v", e)
	}
	e = LaunchExpect(planNow, Launch{Why: "waits for wire it to leave /src/demo"}, plan)
	if e.Note != "waits for wire it to finish: it works in the same folder" {
		t.Fatalf("checkout = %+v", e)
	}
	if e = LaunchExpect(planNow, Launch{Why: "main has 2 of 2 run slots busy", Failed: true, Cause: "bad"}, plan); e.Note != "bad" {
		t.Fatalf("failed = %+v", e)
	}
}

func TestQueueCarriesExpect(t *testing.T) {
	in := Input{Now: planNow, MaxRuns: 2, Plan: freePlan,
		Missions: []contract.Mission{mission("a", "queued", "1", 0)},
		Launches: []Launch{{ID: "q-1", Kind: "session", Account: "spare", Why: "x", Task: "merge batch A\nmore"}}}
	q := queue(in, nil)
	if len(q) != 2 || q[0].Account != "main" || q[0].ExpectedStart == "" || q[0].Reason != "now" {
		t.Fatalf("mission row = %+v", q)
	}
	if q[1].Kind != "launch" || q[1].Title != "merge batch A" || q[1].Account != "spare" || q[1].Reason != "x" {
		t.Fatalf("launch row = %+v", q[1])
	}
}

func TestPreviewQueuesNothing(t *testing.T) {
	ms := []contract.Mission{running("x", planNow.Add(-50*time.Minute), 60), running("y", planNow, 0)}
	in := Input{Now: planNow, MaxRuns: 2, Plan: freePlan, Missions: ms,
		Projects: map[string]any{"projects": []any{map[string]any{"name": "cr-0w", "scope": "personal"}}}}
	if e := Preview(in, Candidate{Project: "cr-0w"}); e.Account != "main" || !e.Start.Equal(planAt(0, 50)) {
		t.Fatalf("queued last = %+v", e)
	}
	if e := Preview(in, Candidate{Project: "cr-0w", Now: true}); !e.Start.Equal(planNow) || e.Note != "past a limit: main has 2 of 2 run slots busy" {
		t.Fatalf("started now = %+v", e)
	}
	if len(in.Missions) != 2 {
		t.Fatal("preview changed the missions")
	}
}

func TestReadPlan(t *testing.T) {
	p := ReadPlan(map[string]any{"default": "spare",
		"scopes": map[string]any{"personal": map[string]any{"account": nil, "why": "out",
			"waits": []any{map[string]any{"name": "spare", "policy": "use", "free_at": "2026-12-16T03:30:00+01:00"}}}},
		"resets": map[string]any{"main": map[string]any{"5h": "2026-12-16T05:40:00+01:00"}}})
	ps := p.Scopes["personal"]
	if ps.Account != "" || len(ps.Waits) != 1 || ps.Waits[0].FreeAt.IsZero() || p.Resets["main"].IsZero() {
		t.Fatalf("plan = %+v", p)
	}
}

// The Start card (item_443): now starts at once past the limits, a later time holds the start, a named
// account brings its own wait.
func TestPreviewStartCardChoices(t *testing.T) {
	ms := []contract.Mission{running("x", planNow.Add(-50*time.Minute), 60), running("y", planNow, 90), mission("q", "queued", "1", 30)}
	in := Input{Now: planNow, MaxRuns: 2, Plan: freePlan, Missions: ms,
		Projects: map[string]any{"projects": []any{map[string]any{"name": "p", "scope": "personal"}}}}
	if e := Preview(in, Candidate{Project: "p", Now: true}); !e.Start.Equal(planNow) || e.Note != "past a limit: main has 2 of 2 run slots busy" {
		t.Fatalf("now = %+v", e)
	}
	if e := Preview(in, Candidate{Project: "p"}); !e.Start.Equal(planNow.Add(40 * time.Minute)) {
		t.Fatalf("next = %+v", e)
	}
	night := planNow.Add(5 * time.Hour)
	if e := Preview(in, Candidate{Project: "p", NotBefore: night}); !e.Start.Equal(night) || e.Account != "main" {
		t.Fatalf("tonight = %+v", e)
	}
	free := planNow.Add(2 * time.Hour)
	in.Plan = Plan{Scopes: map[string]PlanScope{"personal": {Account: "main", Waits: []PlanWait{{Name: "spare", Why: "out", Policy: "ask-first", FreeAt: free}}}}}
	if e := Preview(in, Candidate{Project: "p", Account: "spare"}); e.Account != "spare" || !e.Start.Equal(free) {
		t.Fatalf("named account = %+v", e)
	}
	if len(in.Plan.Scopes) != 1 {
		t.Fatal("preview changed the plan")
	}
}
