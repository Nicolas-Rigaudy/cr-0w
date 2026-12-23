package autopilot

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"
)

// yard is a tick rig with a clock, runs that end and a fake crow-runs fit.
type yard struct {
	st      Store
	d       Deps
	now     time.Time
	items   []Item
	ends    []time.Time // of the runs going now
	max     int
	fit     func(Item) Fit
	starts  []string // refs, in order
	count   map[string]int
	runTime time.Duration
}

func newYard(t *testing.T, now string, slots int, items ...Item) *yard {
	t.Helper()
	at, err := time.ParseInLocation("2006-01-02 15:04", now, time.Local)
	if err != nil {
		t.Fatal(err)
	}
	y := &yard{st: NewStore(t.TempDir()), now: at, max: slots, items: items, count: map[string]int{},
		runTime: 30 * time.Minute, fit: func(Item) Fit { return Fit{OK: true} }}
	y.d = Deps{
		Ready: func() ([]Item, error) { return slices.Clone(y.items), nil },
		Slots: func() (int, int, error) {
			y.ends = slices.DeleteFunc(y.ends, func(e time.Time) bool { return !e.After(y.now) })
			return len(y.ends), y.max, nil
		},
		Fit: func(items []Item) ([]Fit, error) {
			var out []Fit
			for _, it := range items {
				out = append(out, y.fit(it))
			}
			return out, nil
		},
		Dispatch: func(it Item, _, _, _ string) (Result, error) {
			y.ends = append(y.ends, y.now.Add(y.runTime))
			y.starts = append(y.starts, it.Ref)
			y.count[it.Project]++
			return Result{RunID: it.Ref}, nil
		},
		Now: func() time.Time { return y.now },
	}
	for _, it := range items {
		if err := y.st.Set(it.Project, true); err != nil {
			t.Fatal(err)
		}
	}
	return y
}

func (y *yard) tick(t *testing.T) Report {
	t.Helper()
	rep, err := Tick(y.st, y.d)
	if err != nil {
		t.Fatal(err)
	}
	return rep
}

func backlog(project, scope string, n int) []Item {
	var out []Item
	for i := range n {
		out = append(out, Item{Project: project, Scope: scope, Ref: fmt.Sprintf("item_%s%d", project, i)})
	}
	return out
}

func near(got, want, by int) bool { return got >= want-by && got <= want+by }

func TestSharesOverADayMatchWeightsAndHours(t *testing.T) { // item_527 AC1
	items := slices.Concat(backlog("job", "work", 300), backlog("core", "personal", 300), backlog("games", "personal", 300),
		backlog("site", "personal", 300))
	y := newYard(t, "2026-12-15 00:00", 4, items...) // a Tuesday
	for p, w := range map[string]float64{"core": 3, "games": 2} {
		if err := y.st.Weigh(p, w); err != nil {
			t.Fatal(err)
		}
	}
	at := map[string]map[string]int{"night": {}, "work": {}, "evening": {}}
	for day := y.now.Day(); y.now.Day() == day; y.now = y.now.Add(2 * time.Minute) {
		part, m := "work", y.now.Hour()*60+y.now.Minute()
		if m < 8*60+30 {
			part = "night"
		} else if m >= 19*60 {
			part = "evening"
		}
		for _, d := range y.tick(t).Started {
			at[part][d.Project]++
		}
	}
	for part, weights := range map[string]map[string]int{
		"night":   {"job": 0, "core": 3, "games": 2, "site": 1},
		"work":    {"job": 4, "core": 3, "games": 2, "site": 1},
		"evening": {"job": 0, "core": 3, "games": 2, "site": 1},
	} {
		total, sum := 0, 0
		for p, w := range weights {
			total, sum = total+at[part][p], sum+w
		}
		if total < 30 {
			t.Fatalf("%s: %d starts, the slots were not filled", part, total)
		}
		for p, w := range weights {
			if want := total * w / sum; !near(at[part][p], want, 1) || w == 0 && at[part][p] != 0 {
				t.Errorf("%s: %s started %d of %d, want %d", part, p, at[part][p], total, want)
			}
		}
	}
	t.Logf("starts: %v", at)
}

func TestWorkWaitsForItsHours(t *testing.T) {
	for now, next := range map[string]string{
		"2026-12-15 08:29": "2026-12-15 08:30", "2026-12-15 19:00": "2026-12-16 08:30", // Tuesday
		"2026-12-18 20:00": "2026-12-21 08:30", "2026-12-20 12:00": "2026-12-21 08:30", // Friday evening, Sunday
		"2026-12-15 08:30": "", "2026-12-15 18:59": "",
	} {
		y := newYard(t, now, 1, backlog("job", "work", 1)...)
		rep := y.tick(t)
		if next == "" {
			if len(y.starts) != 1 {
				t.Errorf("%s: nothing started", now)
			}
			continue
		}
		if len(y.starts) != 0 || len(rep.Waits) != 1 || rep.Waits[0].Why != "outside work hours" {
			t.Fatalf("%s: started %v waits %+v", now, y.starts, rep.Waits)
		}
		if at, _ := time.Parse(time.RFC3339, rep.Waits[0].At); at.Local().Format("2006-01-02 15:04") != next {
			t.Errorf("%s: expected start %s, want %s", now, rep.Waits[0].At, next)
		}
	}
}

func TestSkipsWhatDoesNotFitAndGivesItsStart(t *testing.T) { // item_527 AC2
	y := newYard(t, "2026-12-15 10:00", 1, backlog("p", "personal", 12)...)
	reset := "2026-12-15T13:00:00+01:00"
	y.fit = func(it Item) Fit {
		if it.Ref == "item_p0" || it.Ref == "item_p1" {
			return Fit{Why: "main has 15% of its 5h window left", At: reset}
		}
		return Fit{OK: true}
	}
	plan, err := PlanFor(y.st, y.d, "p")
	if err != nil || plan.Next == nil || plan.Next.Ref != "item_p2" || plan.Held[0].At != reset || plan.Held[2].Reasons[0] != "after item_p2" {
		t.Fatalf("plan %+v err %v", plan, err)
	}
	rep := y.tick(t)
	if strings.Join(y.starts, ",") != "item_p2" {
		t.Fatalf("started %v", y.starts)
	}
	if len(rep.Waits) != 10 || rep.Waits[0].Ref != "item_p0" || rep.Waits[0].At != reset || !strings.Contains(rep.Waits[0].Why, "5h window") {
		t.Fatalf("waits %+v", rep.Waits)
	}
	if w, err := y.st.Waits(); err != nil || len(w.Items) != 10 || w.TS == "" {
		t.Fatalf("saved waits %+v err %v", w, err)
	}
	if !strings.Contains(rep.Waits[0].Text(), "expected start Tue 15 Dec") {
		t.Fatalf("text %q", rep.Waits[0].Text())
	}
}

func TestLooksAtTenItemsPerSlot(t *testing.T) {
	y := newYard(t, "2026-12-15 10:00", 1, backlog("p", "personal", 12)...)
	y.fit = func(it Item) Fit { return Fit{OK: it.Ref == "item_p10", Why: "too big"} } // the eleventh
	if rep := y.tick(t); len(y.starts) != 0 || len(rep.Waits) != lookAhead {
		t.Fatalf("started %v, %d waits", y.starts, len(rep.Waits))
	}
}

func TestItemsHeldByARunDoNotUseUpTheWindow(t *testing.T) {
	y := newYard(t, "2026-12-15 10:00", 1, backlog("p", "personal", 60)...)
	clash := Fit{Clash: true, Why: "may touch the same files as x, which runs now"}
	free := map[string]bool{"item_p47": true, "item_p50": true}
	y.fit = func(it Item) Fit {
		if free[it.Ref] {
			return Fit{OK: true}
		}
		return clash
	}
	plan, err := PlanFor(y.st, y.d, "p")
	if err != nil || plan.Next == nil || plan.Next.Ref != "item_p47" || plan.Held[0].Reasons[0] != clash.Why {
		t.Fatalf("plan %+v err %v", plan, err)
	}
	y.tick(t)
	if strings.Join(y.starts, ",") != "item_p47" { // the first in roadmap order, one slot
		t.Fatalf("started %v", y.starts)
	}

	// Items without a clash still count: ten of them end the search, however many clash between them.
	y = newYard(t, "2026-12-15 10:00", 1, backlog("p", "personal", 60)...)
	asked := 0
	y.fit = func(it Item) Fit {
		if asked++; asked%2 == 1 {
			return clash
		}
		return Fit{OK: it.Ref == "item_p21", Why: "too big"} // the eleventh without a clash
	}
	if rep := y.tick(t); len(y.starts) != 0 || len(rep.Waits) != 2*lookAhead+1 {
		t.Fatalf("started %v, %d waits", y.starts, len(rep.Waits))
	}
}

func TestAProjectThatWasAwayGetsNoBurst(t *testing.T) {
	y := newYard(t, "2026-12-15 10:00", 1, slices.Concat(backlog("a", "personal", 60), backlog("b", "personal", 60))...)
	y.runTime = time.Minute
	run := func(n int) {
		for range n {
			y.tick(t)
			y.now = y.now.Add(2 * time.Minute)
		}
	}
	y.fit = func(it Item) Fit { return Fit{OK: it.Project == "a", Why: "too big"} }
	run(20)
	y.fit = func(Item) Fit { return Fit{OK: true} }
	y.count = map[string]int{}
	run(10)
	if !near(y.count["a"], 5, 1) || !near(y.count["b"], 5, 1) {
		t.Fatalf("after the wait: %v", y.count)
	}
}

func TestOneOpenProjectMayFillEverySlot(t *testing.T) {
	y := newYard(t, "2026-12-15 10:00", 3, backlog("p", "personal", 5)...)
	if y.tick(t); len(y.starts) != 3 {
		t.Fatalf("started %v", y.starts)
	}
	if rep := y.tick(t); len(y.starts) != 3 || len(rep.Waits) != 2 || rep.Waits[0].Why != "all 3 run slots are busy" {
		t.Fatalf("full slots: started %v waits %+v", y.starts, rep.Waits)
	}
}

func TestARefusedStartTriesTheNextItemAndCostsNoShare(t *testing.T) {
	y := newYard(t, "2026-12-15 10:00", 1, backlog("p", "personal", 6)...)
	ok := y.d.Dispatch
	y.d.Dispatch = func(it Item, l, p, w string) (Result, error) {
		if it.Ref == "item_p0" {
			return Result{}, errors.New("no_room")
		}
		return ok(it, l, p, w)
	}
	rep := y.tick(t)
	if strings.Join(y.starts, ",") != "item_p1" || len(rep.Skipped) != 1 {
		t.Fatalf("started %v skipped %v", y.starts, rep.Skipped)
	}
	if !slices.ContainsFunc(rep.Waits, func(w Wait) bool { return w.Ref == "item_p0" && w.Why == "start refused: no_room" }) {
		t.Fatalf("waits %+v", rep.Waits) // the queue log makes its skip row from it (item_532)
	}
	tries := 0
	y.now = y.now.Add(time.Hour)
	y.d.Dispatch = func(Item, string, string, string) (Result, error) { tries++; return Result{}, errors.New("down") }
	if y.tick(t); tries != maxFailed {
		t.Fatalf("%d tries in one tick", tries)
	}
	if sh, err := y.st.loadShares(); err != nil || sh.Pass["p"] != 1 {
		t.Fatalf("shares %+v err %v", sh, err)
	}
}

func TestALiveYesGoesFirstAtAnyHour(t *testing.T) {
	live := Item{Project: "job", Scope: "work", Ref: "item_live", Gate: GateLive}
	y := newYard(t, "2026-12-15 22:00", 1, append(backlog("a", "personal", 3), live)...)
	if err := y.st.Touch(y.now); err != nil {
		t.Fatal(err)
	}
	ps := map[string]*parked{key("job", "item_live"): {Project: "job", Ref: "item_live", Gate: GateLive, State: stAnswered,
		Replied: y.now.UTC().Format(time.RFC3339)}}
	if err := y.st.saveParked(ps); err != nil {
		t.Fatal(err)
	}
	if y.tick(t); strings.Join(y.starts, ",") != "item_live" {
		t.Fatalf("started %v", y.starts)
	}
}

func TestAFailedFitCheckStartsNothing(t *testing.T) {
	y := newYard(t, "2026-12-15 10:00", 1, backlog("p", "personal", 1)...)
	y.d.Fit = func([]Item) ([]Fit, error) { return nil, errors.New("cdx is down") }
	if _, err := Tick(y.st, y.d); err == nil || len(y.starts) != 0 {
		t.Fatalf("err %v started %v", err, y.starts)
	}
}

func TestWeightsAndHoursSurviveTheSwitch(t *testing.T) {
	st := NewStore(t.TempDir())
	if err := writeFile(st.Flags, []byte(`{"projects":{},"hours":{"start":"09:00"}}`)); err != nil {
		t.Fatal(err)
	}
	if err := errors.Join(st.Weigh("p", 3), st.Set("p", true), st.Set("p", false)); err != nil {
		t.Fatal(err)
	}
	f, err := st.read()
	if err != nil || f.weight("p", "work") != 3 || f.weight("q", "work") != 4 || f.weight("q", "personal") != 1 || f.Hours.Start != "09:00" {
		t.Fatalf("file %+v err %v", f, err)
	}
	if st.Weigh("p", 0) == nil || st.Weigh("p", -1) == nil {
		t.Fatal("bad weight taken")
	}
	if _, _, _, err := (&Hours{Start: "9h"}).window(); err == nil {
		t.Fatal("bad hours taken")
	}
}
