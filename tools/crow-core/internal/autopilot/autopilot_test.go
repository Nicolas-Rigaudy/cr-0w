package autopilot

import (
	"errors"
	"strings"
	"testing"
	"time"
)

func fixture(t *testing.T) (Store, *[]string, Deps) {
	t.Helper()
	st := NewStore(t.TempDir())
	var started []string
	d := Deps{
		Ready: func() ([]Item, error) {
			return []Item{
				{Project: "alpha", Ref: "item_1", Title: "one", Path: "/a/1.md"},
				{Project: "alpha", Ref: "item_2", Title: "two", Path: "/a/2.md"},
				{Project: "beta", Ref: "item_3", Title: "three", Path: "/b/3.md"},
			}, nil
		},
		Slots: func() (int, int, error) { return 0, 2, nil },
		Dispatch: func(project, label, prompt, logics string) (Result, error) {
			started = append(started, project+"/"+logics)
			return Result{RunID: "run-" + logics, Account: "acct-a"}, nil
		},
		Notes: func(string) string { return "" },
		Home:  "/crow/home",
		Now:   func() time.Time { return time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC) },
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

func TestSkipsSkippedAndBlockedNotes(t *testing.T) {
	st, started, d := fixture(t)
	_ = st.Set("alpha", true)
	d.Notes = func(p string) string {
		if p == "/a/1.md" {
			return "- 2026-12-15 Lane A run: skipped, needs a pick"
		}
		return "- Dependencies: none"
	}
	if _, err := Tick(st, d); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(*started, ","); got != "alpha/item_2" {
		t.Fatalf("started %q", got)
	}
	if !Held("Blocked on x") || Held("unblocking later") {
		t.Fatal("Held matches whole words skipped or blocked")
	}
}

func TestRefusedDispatchRecordsNothing(t *testing.T) {
	st, _, d := fixture(t)
	_ = st.Set("alpha", true)
	d.Dispatch = func(_, _, _, _ string) (Result, error) { return Result{}, errors.New("no allowed account") }
	rep, err := Tick(st, d)
	if err != nil || len(rep.Started) != 0 || len(rep.Skipped) != 1 {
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
