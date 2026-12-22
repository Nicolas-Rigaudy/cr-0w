package work

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	"crow-core/contract"
)

func usd(v *float64) float64 {
	if v == nil {
		return -1
	}
	return *v
}

func ptr[T any](v T) *T { return &v }

// item_494 AC1: a mission with two runs is one unit with two attempts and the summed cost.
func TestMissionIsOneUnit(t *testing.T) {
	in := linkedInput(
		[]any{map[string]any{"kind": "run", "pid": 9.0, "run_id": "r2", "cwd": "/p/demo.wt/x", "state": "working",
			"mission": linkedID, "started_at": "2026-11-13T11:00:00Z", "run_kind": "task", "account": "b"}},
		nil, nil, nil)
	in.Dispatch["mission_runs"] = []any{
		// r1 ended days ago: superseded, out of the finished window
		map[string]any{"run_id": "r1", "mission": linkedID, "account": "a", "started_at": "2026-11-10T09:00:00Z",
			"ended_at": "2026-11-10T10:00:00Z", "cost_usd": 1.25, "budget_usd": 25.0, "cold": true},
		map[string]any{"run_id": "r2", "mission": linkedID, "account": "b", "started_at": "2026-11-13T11:00:00Z",
			"ended_at": nil, "cost_usd": 0.5, "budget_usd": 10.0, "cold": false},
		map[string]any{"run_id": "r9", "mission": "gone", "cost_usd": 99.0},
	}
	items := Build(in)
	if len(items) != 1 {
		t.Fatalf("%d units, want 1: %+v", len(items), items)
	}
	m := items[0]
	if m.ID != "mission:"+linkedID || m.WorkKind != "build" || m.State != "working" || usd(m.CostUSD) != 1.75 || usd(m.BudgetUSD) != 10 {
		t.Errorf("unit = %s %s %s cost %v budget %v", m.ID, m.WorkKind, m.State, usd(m.CostUSD), usd(m.BudgetUSD))
	}
	if m.Round != 0 || m.RoundsCap != 0 {
		t.Errorf("linked mission has round %d/%d", m.Round, m.RoundsCap)
	}
	if len(m.Attempts) != 2 {
		t.Fatalf("attempts = %+v", m.Attempts)
	}
	a, b := m.Attempts[0], m.Attempts[1]
	if a.Run != "r1" || a.Account != "a" || a.Started != "2026-11-10T09:00:00Z" || a.Ended != "2026-11-10T10:00:00Z" || !a.Cold || usd(a.CostUSD) != 1.25 || a.State != "" {
		t.Errorf("first attempt = %+v", a)
	}
	if b.Run != "r2" || b.Account != "b" || b.Ended != "" || b.Cold || b.State != "working" {
		t.Errorf("second attempt = %+v", b)
	}
}

// A core-run mission: the record gives round, budget and runs; the ledger adds the costs.
func TestCoreMissionUnit(t *testing.T) {
	m := contract.Mission{ID: "m1", Kind: "plan", Project: "demo", State: "running", Version: 1, Budget: contract.Budget{BudgetUSD: 5},
		Updated: "2026-11-13T11:00:00Z", Runs: []contract.Run{
			{Run: "r1", Mission: "m1", Account: "a", Version: 1, Cold: true, Started: "2026-11-13T09:00:00Z", Ended: ptr("2026-11-13T10:00:00Z"), Cause: ptr("done")},
			{Run: "r2", Mission: "m1", Account: "a", Version: 2, Started: "2026-11-13T11:00:00Z"},
		}}
	in := Input{Now: now, Missions: []contract.Mission{m}, RoundsCap: func(k string) int { return map[string]int{"plan": 3}[k] },
		Dispatch: map[string]any{"mission_runs": []any{map[string]any{"run_id": "r1", "mission": "m1", "cost_usd": 0.4, "budget_usd": 9.0, "cold": true}}}}
	u := Build(in)[0]
	if u.WorkKind != "plan" || u.Round != 2 || u.RoundsCap != 3 || usd(u.BudgetUSD) != 5 || usd(u.CostUSD) != 0.4 {
		t.Errorf("unit = %s round %d/%d budget %v cost %v", u.WorkKind, u.Round, u.RoundsCap, usd(u.BudgetUSD), usd(u.CostUSD))
	}
	if len(u.Attempts) != 2 || !u.Attempts[0].Cold || u.Attempts[1].Cold {
		t.Errorf("attempts = %+v", u.Attempts)
	}
}

// A done core mission whose run has commits to land asks: the run has no row to ask with,
// and the mission stays past DoneFor until the ask ends.
func TestMissionAsksForItsRun(t *testing.T) {
	m := contract.Mission{ID: "m1", Kind: "build", Project: "demo", State: "done", Version: 1, Updated: "2026-11-10T10:00:00Z",
		Runs: []contract.Run{{Run: "r1", Mission: "m1", Version: 1, Started: "2026-11-10T09:00:00Z", Ended: ptr("2026-11-10T10:00:00Z"), Cause: ptr("done")}}}
	run := map[string]any{"run_id": "r1", "project": "demo", "status": "done", "ended_at": "2026-11-10T10:00:00Z", "mission": "m1",
		"shipping": map[string]any{"branch": "b", "main": "main", "unpushed": 1.0, "unlanded": 1.0}}
	in := Input{Now: now, Missions: []contract.Mission{m}, Dispatch: map[string]any{"finished": []any{run}},
		Projects: map[string]any{"projects": []any{map[string]any{"name": "demo", "scope": "personal"}}}}
	items := Build(in)
	if len(items) != 1 {
		t.Fatalf("items = %+v", items)
	}
	u := items[0]
	if u.State != "needs" || u.Why != "run: Ready to land: 1 commit on b" || u.WaitS == nil || u.Attempts[0].Land == nil {
		t.Errorf("unit = %s %q %+v", u.State, u.Why, u.Attempts)
	}
	run["dismissed"] = true
	if items := Build(in); len(items) != 0 {
		t.Errorf("kept on branch: still listed %+v", items)
	}
}

// item_494 AC2: every mission kind and every dispatch kind reaches its unit.
func TestEveryUnitHasItsKind(t *testing.T) {
	root := filepath.Join("..", "..", "..", "..")
	files, _ := filepath.Glob(filepath.Join(root, "logics/specs/req_037_run_contract/kinds/*.yaml"))
	if len(files) == 0 {
		t.Fatal("no mission kind files")
	}
	in := Input{Now: now, Dispatch: map[string]any{}}
	want := map[string]string{}
	for _, f := range files {
		k := strings.TrimSuffix(filepath.Base(f), ".yaml")
		for _, st := range []string{"queued", "running"} { // a running build with no run is a linked mission
			id := k + "-" + st
			in.Missions = append(in.Missions, contract.Mission{ID: id, Kind: k, State: st, Updated: "2026-11-13T11:00:00Z"})
			want["mission:"+id] = k
		}
	}
	src, err := os.ReadFile(filepath.Join(root, "bin/crow_lib.py"))
	if err != nil {
		t.Fatal(err)
	}
	_, block, _ := strings.Cut(string(src), "\nRUN_KINDS = {\n")
	block, _, _ = strings.Cut(block, "\n}\n")
	kinds := regexp.MustCompile(`(?m)^    "([a-z-]+)": \{`).FindAllStringSubmatch(block, -1)
	if len(kinds) < 6 {
		t.Fatalf("dispatch kinds = %v", kinds)
	}
	var agents, finished []any
	for _, k := range kinds {
		agents = append(agents, map[string]any{"kind": "run", "run_id": "live-" + k[1], "run_kind": k[1]})
		finished = append(finished, map[string]any{"run_id": "done-" + k[1], "status": "done", "run_kind": k[1], "cost_usd": 2.0, "budget_usd": 8.0})
		want["run:live-"+k[1]], want["run:done-"+k[1]] = k[1], k[1]
	}
	in.Dispatch["agents"], in.Dispatch["finished"] = agents, finished
	got := byID(Build(in))
	for id, k := range want {
		if it, ok := got[id]; !ok || it.WorkKind != k {
			t.Errorf("%s: work_kind = %q, want %q", id, it.WorkKind, k)
		}
	}
	if r := got["run:done-task"]; usd(r.CostUSD) != 2 || usd(r.BudgetUSD) != 8 || len(r.Attempts) != 1 || r.Attempts[0].Run != "done-task" {
		t.Errorf("run without a mission = %+v", r)
	}
}

// Sessions carry live when the owner has them open; a run never does.
func TestLiveSessions(t *testing.T) {
	items := byID(Build(Input{Now: now, Dispatch: map[string]any{"agents": []any{
		map[string]any{"kind": "session", "pid": 1.0, "attached": true},
		map[string]any{"kind": "session", "pid": 2.0, "attached": false},
		map[string]any{"kind": "run", "run_id": "r", "attached": true},
	}}}))
	got := []bool{items["session:1"].Live, items["session:2"].Live, items["run:r"].Live}
	if !slices.Equal(got, []bool{true, false, false}) {
		t.Errorf("live = %v", got)
	}
}
