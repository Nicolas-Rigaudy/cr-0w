package autopilot

import (
	"errors"
	"strings"
	"testing"
	"time"
)

var worktrees, prompts []string

func fixture(t *testing.T) (Store, *[]string, Deps) {
	t.Helper()
	st := NewStore(t.TempDir())
	var started []string
	worktrees, prompts = nil, nil
	d := Deps{
		Ready: func() ([]Item, error) {
			return []Item{
				{Project: "alpha", Ref: "item_1", Title: "one", Path: "/a/1.md"},
				{Project: "alpha", Ref: "item_2", Title: "two", Path: "/a/2.md"},
				{Project: "beta", Ref: "item_3", Title: "three", Path: "/b/3.md"},
			}, nil
		},
		Slots: func() (int, int, error) { return 0, 2, nil },
		Dispatch: func(it Item, label, prompt, worktree string) (Result, error) {
			started = append(started, it.Project+"/"+it.Ref)
			worktrees = append(worktrees, worktree)
			prompts = append(prompts, prompt)
			return Result{RunID: "run-" + it.Ref, Account: "acct-a"}, nil
		},
		Home: "/srv/crow",
		Now:  func() time.Time { return time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC) },
	}
	return st, &started, d
}

func TestOffByDefaultStartsNothing(t *testing.T) { // AC2
	st, started, d := fixture(t)
	rep, err := Tick(st, d)
	if err != nil || len(rep.Started) != 0 || len(*started) != 0 {
		t.Fatalf("rep %+v err %v started %v", rep, err, *started)
	}
	if err := st.Set("alpha", true); err != nil {
		t.Fatal(err)
	}
	if err := st.Set("alpha", false); err != nil {
		t.Fatal(err)
	}
	if rep, _ = Tick(st, d); len(rep.Started) != 0 {
		t.Fatalf("off again still started %+v", rep)
	}
}

func TestStartsFirstReadyItemAndRecordsDecision(t *testing.T) { // AC1
	st, started, d := fixture(t)
	d.Slots = func() (int, int, error) { return 1, 2, nil }
	if err := st.Set("alpha", true); err != nil {
		t.Fatal(err)
	}
	rep, err := Tick(st, d)
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(*started, ","); got != "alpha/item_1" {
		t.Fatalf("started %q", got)
	}
	dec, _ := st.Recent(5)
	if len(dec) != 1 || dec[0].RunID != "run-item_1" || dec[0].Account != "acct-a" || dec[0].Reason == "" {
		t.Fatalf("decisions %+v", dec)
	}
	if !strings.Contains(rep.Started[0].Line(), "Autopilot alpha: started item_1 on acct-a") {
		t.Fatalf("line %q", rep.Started[0].Line())
	}
	// the same item is not started again; the next tick takes the next one
	if _, err := Tick(st, d); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(*started, ","); got != "alpha/item_1,alpha/item_2" {
		t.Fatalf("second tick started %q", got)
	}
	if _, err := Tick(st, d); err != nil || len(*started) != 2 {
		t.Fatalf("nothing left, started %v err %v", *started, err)
	}
}

func TestNeedsAFreeSlot(t *testing.T) {
	st, started, d := fixture(t)
	_ = st.Set("alpha", true)
	_ = st.Set("beta", true)
	d.Slots = func() (int, int, error) { return 2, 2, nil }
	if _, err := Tick(st, d); err != nil || len(*started) != 0 {
		t.Fatalf("full slots started %v err %v", *started, err)
	}
	d.Slots = func() (int, int, error) { return 1, 2, nil }
	if _, err := Tick(st, d); err != nil || len(*started) != 1 {
		t.Fatalf("one free slot started %v err %v", *started, err)
	}
}

func TestHeldItemNeverStarts(t *testing.T) { // item_498 AC1, AC2
	st, started, d := fixture(t)
	_ = st.Set("alpha", true)
	d.Ready = func() ([]Item, error) {
		return []Item{
			{Project: "alpha", Ref: "item_1", Path: "/a/1.md", Held: []string{"needs item_0: Ready on main"}},
			{Project: "alpha", Ref: "item_2", Path: "/a/2.md", Held: []string{"owner gate"}},
			{Project: "alpha", Ref: "item_3", Path: "/a/3.md"},
		}, nil
	}
	for n := 0; n < 3; n++ {
		if _, err := Tick(st, d); err != nil {
			t.Fatal(err)
		}
	}
	if got := strings.Join(*started, ","); got != "alpha/item_3" {
		t.Fatalf("started %q", got)
	}
	p, err := PlanFor(st, d, "alpha")
	if err != nil || p.Next != nil || len(p.Held) != 3 {
		t.Fatalf("plan %+v err %v", p, err)
	}
	if p.Held[0].Reasons[0] != "needs item_0: Ready on main" || p.Held[1].Reasons[0] != "owner gate" {
		t.Fatalf("held %+v", p.Held)
	}
}

func TestFollowsGateOrder(t *testing.T) { // item_498 AC3: crow-ready --gate sorts, Tick keeps it
	st, started, d := fixture(t)
	d.Slots = func() (int, int, error) { return 1, 2, nil }
	_ = st.Set("alpha", true)
	d.Ready = func() ([]Item, error) {
		return []Item{
			{Project: "alpha", Ref: "item_9", Order: "roadmap 1"},
			{Project: "alpha", Ref: "item_4", Order: "req_1 backlog 1"},
		}, nil
	}
	rep, _ := Tick(st, d)
	if got := strings.Join(*started, ","); got != "alpha/item_9" || !strings.Contains(rep.Started[0].Reason, "roadmap 1") {
		t.Fatalf("started %q reason %+v", got, rep.Started)
	}
}

func TestEachRunGetsItsOwnWorktree(t *testing.T) { // item_498 AC4
	st, started, d := fixture(t)
	_ = st.Set("alpha", true)
	d.Ready = func() ([]Item, error) {
		return []Item{
			{Project: "alpha", Ref: "item_491_dispatch_kinds", Path: "/a/491.md"},
			{Project: "alpha", Ref: "item_492_research", Path: "/a/492.md"},
		}, nil
	}
	_, _ = Tick(st, d)
	_, _ = Tick(st, d)
	if len(*started) != 2 || len(worktrees) != 2 || worktrees[0] == worktrees[1] {
		t.Fatalf("started %v worktrees %v", *started, worktrees)
	}
	if worktrees[0] != "item-491-autopilot" || worktrees[1] != "item-492-autopilot" {
		t.Fatalf("worktrees %v", worktrees)
	}
	for _, want := range []string{"/srv/crow/local/owner-prefs.md", "acceptance criteria", "item-491-autopilot"} {
		if !strings.Contains(prompts[0], want) {
			t.Fatalf("prompt lacks %q:\n%s", want, prompts[0])
		}
	}
}

func TestPlanStartsNothing(t *testing.T) {
	st, started, d := fixture(t)
	p, err := PlanFor(st, d, "alpha")
	if err != nil || p.On || p.Next == nil || p.Next.Ref != "item_1" || len(*started) != 0 {
		t.Fatalf("plan %+v err %v started %v", p, err, *started)
	}
	if len(p.Held) != 1 || p.Held[0].Reasons[0] != "after item_1" {
		t.Fatalf("held %+v", p.Held)
	}
	if dec, _ := st.Recent(5); len(dec) != 0 {
		t.Fatalf("plan recorded %+v", dec)
	}
}

func TestRefusedDispatchRecordsNothing(t *testing.T) {
	st, _, d := fixture(t)
	_ = st.Set("alpha", true)
	d.Dispatch = func(Item, string, string, string) (Result, error) { return Result{}, errors.New("no allowed account") }
	rep, err := Tick(st, d)
	if err != nil || len(rep.Started) != 0 || len(rep.Skipped) != 2 {
		t.Fatalf("rep %+v err %v", rep, err)
	}
	if dec, _ := st.Recent(5); len(dec) != 0 {
		t.Fatalf("decisions %+v", dec)
	}
}

func TestQueuedStartLine(t *testing.T) {
	d := Decision{Project: "alpha", Ref: "item_1", Queued: "q1", Reason: "r"}
	if got := d.Line(); got != "Autopilot alpha: queued item_1 (r)" {
		t.Fatal(got)
	}
}
