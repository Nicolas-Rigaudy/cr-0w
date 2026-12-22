package api

import (
	"encoding/json"
	"testing"
	"time"

	"crow-core/contract"
	landing "crow-core/internal/land"
)

// A run folded into its mission (item_494) keeps its actions: Push finds it, a landing marks
// it and its mission, and a run core only knows from history is not pushable.
func TestFoldedRunKeepsItsActions(t *testing.T) {
	land := &contract.WorkLand{Branch: "b", Main: "main", Count: 2}
	items := []contract.WorkItem{{ID: "mission:m", Kind: contract.WorkMission, Mission: "m", State: "needs", Why: "run: Ready to land: 2 commits on b",
		Source: contract.WorkSource{Section: "missions", Ref: "m"}, Attempts: []contract.WorkAttempt{
			{Run: "old"},
			{Run: "r1", State: "needs", Project: "demo", Why: "Ready to land: 2 commits on b", Land: land},
			{Run: "r2", State: "needs", Project: "demo", Why: "1 commit not pushed (c)", Push: &contract.WorkPush{Branch: "c", Allowed: true}},
		}}}
	if it := runItem(items, "r2"); it == nil || it.Push == nil || it.Project != "demo" || it.Why != "1 commit not pushed (c)" {
		t.Errorf("r2 = %+v", it)
	}
	for _, id := range []string{"", "old", "nope"} {
		if it := runItem(items, id); it != nil {
			t.Errorf("runItem(%q) = %+v, want nil", id, it)
		}
	}
	markLanding(items, map[string]landing.Progress{"r1": {RunID: "r1", Step: landing.StepCheck, Since: time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC)}})
	const why = "Landing 2 commits from b on main: check"
	if a := items[0].Attempts[1]; a.Land.State != "landing" || a.Land.Step != "check" || a.Land.Since != "2026-12-22T10:00:00Z" || a.Why != why || items[0].Why != "run: "+why {
		t.Errorf("attempt %q %+v, mission %q", a.Why, a.Land, items[0].Why)
	}
}

// Push works through the API on a run that belongs to a mission.
func TestPushFoldedRun(t *testing.T) {
	s, repo, bare := runPushServer(t, "work", "item-7")
	s.mu.Lock()
	err := s.syncStore()
	ms := s.storeMissions()
	s.mu.Unlock()
	if err != nil || len(ms) == 0 {
		t.Fatalf("missions %d, err %v", len(ms), err)
	}
	fetch := s.ext["dispatch"].src.Fetch
	s.ext["dispatch"].src.Fetch = func() (any, error) {
		v, err := fetch()
		if err == nil {
			v.(map[string]any)["finished"].([]any)[0].(map[string]any)["mission"] = ms[0].ID
		}
		return v, err
	}
	s.Refresh("dispatch")
	sec, err := s.work()
	if err != nil {
		t.Fatal(err)
	}
	for _, it := range sec.Data.([]contract.WorkItem) {
		if it.Kind == contract.WorkRun {
			b, _ := json.Marshal(it)
			t.Errorf("run still has its own unit: %s", b)
		}
	}
	if w := do(t, s, post("/api/dispatch/c0de0001/push", "")); w.Code != 200 {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	if got, want := gitT(t, bare, "rev-parse", "item-7"), gitT(t, repo, "rev-parse", "item-7"); got != want {
		t.Errorf("remote item-7 = %s, want %s", got, want)
	}
}
