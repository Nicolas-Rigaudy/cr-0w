package mission

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/contract"
)

// budgetEnd is a run cut by its budget with a known spend.
func budgetEnd(spent, budget float64) RunState {
	st := ended("budget", 125)
	st.CostUSD, st.BudgetUSD = &spent, &budget
	return st
}

// startResearch queues one research mission and starts its run r1.
func startResearch(t *testing.T, env Env, r *fakeRunner) string {
	t.Helper()
	m, err := env.New(research("Compare push providers for the Android app."))
	if err != nil {
		t.Fatal(err)
	}
	tick(t, env, r)
	return m.ID
}

func tick(t *testing.T, env Env, r Runner) TickReport {
	t.Helper()
	rep, err := env.Tick(r, 2)
	if err != nil {
		t.Fatal(err)
	}
	return rep
}

// AC1: the 2026-12-18 research run wrote report v1 with one question, then crossed its budget.
// Its events up to run_start are replayed, then the tick reads the end.
func TestBudgetEndReplayTakesTheReport(t *testing.T) {
	env, root := newEnv(t)
	id := "20261218-research-queue-flow"
	if err := os.CopyFS(filepath.Join(root, id), os.DirFS("testdata/budget-end")); err != nil {
		t.Fatal(err)
	}
	st := ended("budget", 125)
	five := 5.0
	st.BudgetUSD = &five // cdx kept no spend for that run
	r := &fakeRunner{ends: map[string]RunState{"a505994262e54831b611b9bc7244339c": st}}
	tick(t, env, r)

	m := show(t, env, id)
	if m.State != "done" || m.Version != 1 || m.Incident != "" {
		t.Fatalf("mission = %s v%d incident %q", m.State, m.Version, m.Incident)
	}
	if run := m.Runs[0]; *run.Cause != "budget" || run.OverBudget != "over budget of $5" {
		t.Errorf("run = cause %s, %q", *run.Cause, run.OverBudget)
	}
	d, err := env.InboxShow(id + "/v1")
	if err != nil {
		t.Fatal(err)
	}
	if d.Item.State != "open" || len(d.Questions) != 1 || d.Questions[0].Choices == nil || len(*d.Questions[0].Choices) != 5 {
		t.Errorf("the report's ask is not open in the Inbox: %+v", d)
	}
	if len(r.dispatched) != 0 {
		t.Errorf("a delivered mission was started again: %+v", r.dispatched)
	}
}

func TestBudgetEndWithReportNamesTheSpend(t *testing.T) {
	env, root := newEnv(t)
	r := &fakeRunner{ends: map[string]RunState{}}
	id := startResearch(t, env, r)
	writeVersion(t, root, id, "report.v1.md", "ready", 1)
	r.ends["r1"] = budgetEnd(5.02, 5)
	tick(t, env, r)
	m := show(t, env, id)
	if m.State != "done" || m.Runs[0].OverBudget != "over budget $5.02 of $5" || m.BudgetPaused() {
		t.Fatalf("mission = %+v", m)
	}
	b, _ := os.ReadFile(filepath.Join(root, id, "events.jsonl"))
	if !strings.Contains(string(b), `"cause":"over_budget"`) {
		t.Errorf("no over_budget incident:\n%s", b)
	}
}

// AC2: no report, or one that fails the contract check: the mission pauses, and the owner's
// Continue gives the next run twice the budget once.
func TestBudgetEndWithoutReportPausesThenContinues(t *testing.T) {
	env, root := newEnv(t)
	r := &fakeRunner{ends: map[string]RunState{}}
	id := startResearch(t, env, r)
	if _, err := env.Continue(id, "nest"); err == nil {
		t.Fatal("a running mission continued")
	}
	if err := os.WriteFile(filepath.Join(root, id, "report.v1.md"), []byte("# half a report\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	r.ends["r1"] = budgetEnd(5.02, 5)
	tick(t, env, r)
	m := show(t, env, id)
	if m.State != "waiting" || !m.BudgetPaused() {
		t.Fatalf("mission = %+v", m)
	}
	tick(t, env, r)
	if len(r.dispatched) != 1 {
		t.Fatal("a paused mission started again on its own")
	}

	m, err := env.Continue(id, "nest")
	if err != nil {
		t.Fatal(err)
	}
	if m.State != "queued" || m.RunBudget() != 10 || m.Budget.BudgetUSD != 5 {
		t.Fatalf("continued = %+v", m)
	}
	tick(t, env, r)
	d := r.dispatched[1]
	if d.BudgetUSD != 10 || d.ContinueRun != "r1" {
		t.Errorf("dispatch = %+v", d)
	}
	note, err := os.ReadFile(filepath.Join(root, id, ResumeNote))
	if err != nil || !strings.Contains(string(note), "cut by its budget") || !strings.Contains(string(note), "Write version 1 next") {
		t.Errorf("note = %q, %v", note, err)
	}

	r.ends["r2"] = budgetEnd(10.4, 10)
	tick(t, env, r)
	if m = show(t, env, id); !m.BudgetPaused() || m.RunBudget() != 5 {
		t.Errorf("after the raised run: state %s, next budget %v", m.State, m.RunBudget())
	}
}

// AC2: Cancel closes a paused mission.
func TestBudgetPausedCancels(t *testing.T) {
	env, _ := newEnv(t)
	r := &fakeRunner{ends: map[string]RunState{}}
	id := startResearch(t, env, r)
	r.ends["r1"] = budgetEnd(5.02, 5)
	tick(t, env, r)
	if _, err := env.Cancel(id, "not needed", "nest", func(string) {}); err != nil {
		t.Fatal(err)
	}
	if m := show(t, env, id); m.State != "cancelled" {
		t.Errorf("state = %s", m.State)
	}
}

// AC3: the ends that broke stay failures.
func TestBrokenEndsStillFail(t *testing.T) {
	for state, cause := range map[string]string{"failed": "error", "stuck": "timeout"} {
		env, _ := newEnv(t)
		r := &fakeRunner{ends: map[string]RunState{}}
		id := startResearch(t, env, r)
		r.ends["r1"] = ended(state, 1)
		tick(t, env, r)
		if m := show(t, env, id); m.State != "failed" || *m.Runs[0].Cause != cause || m.Runs[0].OverBudget != "" {
			t.Errorf("%s: mission = %+v", state, m)
		}
	}
}

func TestOverBudgetText(t *testing.T) {
	spent := 5.02
	for want, got := range map[string]string{
		"over budget $5.02 of $5": contract.OverBudgetText(&spent, 5),
		"over budget of $2.5":     contract.OverBudgetText(nil, 2.5),
		"over budget $5.02":       contract.OverBudgetText(&spent, 0),
		"over budget":             contract.OverBudgetText(nil, 0),
	} {
		if got != want {
			t.Errorf("got %q, want %q", got, want)
		}
	}
}
