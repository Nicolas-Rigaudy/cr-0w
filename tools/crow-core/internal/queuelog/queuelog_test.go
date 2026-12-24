package queuelog

import (
	"errors"
	"os"
	"strings"
	"testing"
	"time"
)

var day = time.Date(2026, 12, 22, 6, 0, 0, 0, time.UTC)

func at(h float64) time.Time { return day.Add(time.Duration(h * float64(time.Hour))) }
func ts(h float64) string    { return stamp(at(h)) }
func usd(v float64) *float64 { return &v }

// rig runs passes over records a test changes between them.
type rig struct {
	t    *testing.T
	s    Store
	in   Inputs
	seen time.Time
	sum  func(string) (string, error)
}

func newRig(t *testing.T) *rig {
	r := &rig{t: t, s: NewStore(t.TempDir(), t.TempDir())}
	r.pass(0)
	return r
}

func (r *rig) pass(h float64) *Sent {
	r.t.Helper()
	out, err := r.s.Pass(Deps{
		Inputs:    func() (Inputs, error) { return r.in, nil },
		OwnerSeen: func() time.Time { return r.seen },
		Now:       func() time.Time { return at(h) },
		Summary:   r.sum,
	})
	if err != nil {
		r.t.Fatal(err)
	}
	return out
}

func (r *rig) want(h float64, trigger string) *Sent {
	r.t.Helper()
	out := r.pass(h)
	got := ""
	if out != nil {
		got = out.Trigger
	}
	if got != trigger {
		r.t.Fatalf("at %.2fh: trigger %q, want %q", h, got, trigger)
	}
	return out
}

func (r *rig) run(id, label string, from float64) {
	r.in.Runs = append(r.in.Runs, Run{ID: id, Project: "p", Label: label, Ref: "item_" + id, Kind: "feat", Started: ts(from), Status: "running"})
}

func (r *rig) end(id, status string, h, cost float64) {
	for i := range r.in.Runs {
		if x := &r.in.Runs[i]; x.ID == id {
			x.Status, x.Ended, x.CostUSD, x.Seconds = status, ts(h), usd(cost), 600
		}
	}
}

func (r *rig) land(id, state string, h float64) {
	r.in.Landings = append(r.in.Landings, Landing{TS: ts(h), RunID: id, Project: "p", Branch: "feat/x-" + id, State: state, Step: "tests", Reason: "red"})
}

// AC1: a simulated day leaves one row per start, end, skip, park and land, with source and cost.
func TestDayHasARowPerDecision(t *testing.T) {
	r := newRig(t)
	r.run("1", "tonight-a", 1)
	r.run("2", "by-hand", 1)
	r.run("3", "now-b", 1)
	r.in.Skipped = []Skipped{{Project: "p", Ref: "item_9", Why: "account at 91%", At: ts(5)}}
	r.pass(1.1)
	r.in.Skipped[0].Why = "account at 92%" // same reason
	r.pass(1.2)
	r.end("1", "done", 2, 2)
	r.end("2", "failed", 2, 1)
	r.end("3", "done", 2, 4)
	r.run("4", "land-review-feat-x-1-abc", 2.1)
	r.end("4", "done", 2.2, 0.5)
	r.land("1", "landed", 2.3)
	r.land("3", "needs", 2.3)
	r.in.Parked = []Parked{{TS: ts(2.4), Project: "p", Ref: "item_7", Ask: "ask-1", Gate: "design"}}
	r.in.Skipped[0].Why = "slot busy"
	r.pass(2.5)
	r.pass(2.6)

	rows, err := r.s.Rows(time.Time{})
	if err != nil {
		t.Fatal(err)
	}
	n, by := map[string]int{}, map[string]Row{}
	for _, x := range rows {
		n[x.Action]++
		by[x.Action+x.RunID] = x
		if x.Source == "" {
			t.Errorf("no source: %+v", x)
		}
	}
	for a, w := range map[string]int{Start: 4, End: 4, Skip: 2, Park: 2, Land: 1} {
		if n[a] != w {
			t.Errorf("%s rows = %d, want %d", a, n[a], w)
		}
	}
	if l := by["land1"]; l.CostUSD == nil || *l.CostUSD != 2.5 || l.Source != "tonight" {
		t.Errorf("land row = %+v, want run + review cost 2.5 from tonight", l)
	}
	if by["start2"].Source != "manual" || by["start4"].Source != "land" {
		t.Errorf("sources = %q, %q", by["start2"].Source, by["start4"].Source)
	}
}

// A landing made by branch has no run id: the ledger's branch gives its source and build cost.
func TestLandingByBranchFindsItsBuilds(t *testing.T) {
	r := newRig(t)
	add := func(id, project, branch, label string, h, cost float64) {
		r.in.Runs = append(r.in.Runs, Run{ID: id, Project: project, Branch: branch, Label: label, Ref: "item_" + id, Kind: "build",
			Account: "acc-" + id, Started: ts(h), Ended: ts(h + 0.1), Status: "done", CostUSD: usd(cost)})
	}
	add("fix", "p", "mission/x", "x-fix", 1.5, 2) // listed first, started second
	add("build", "p", "mission/x", "tonight-x", 1, 4)
	add("review", "p", "mission/x", "land-review-mission-x-abc", 2, 0.5)
	add("other", "q", "mission/x", "now-x", 1, 100)
	add("sibling", "p", "mission/x-2", "now-x-2", 1, 100)
	add("later", "p", "mission/x", "now-again", 4, 100)
	r.in.Landings = []Landing{
		{TS: ts(3), RunID: "branch:p:mission/x", Project: "p", Branch: "mission/x", State: "landed"},
		{TS: ts(3), RunID: "branch:p:mission/none", Project: "p", Branch: "mission/none", State: "landed"},
	}
	r.pass(5)
	rows, err := r.s.Rows(time.Time{})
	if err != nil {
		t.Fatal(err)
	}
	by := map[string]Row{}
	for _, x := range rows {
		if x.Action == Land {
			by[x.Title] = x
		}
	}
	if l := by["mission/x"]; l.Source != "tonight" || l.Ref != "item_build" || l.Kind != "build" || l.Account != "acc-build" || l.CostUSD == nil || *l.CostUSD != 6.5 {
		t.Errorf("land row = %+v, want the first build and cost 6.5", l)
	}
	if l := by["mission/none"]; l.Source != "manual" || l.CostUSD != nil {
		t.Errorf("land row without a run = %+v, want manual at an unknown cost", l)
	}
}

// AC2: each trigger sends one report.
func TestNeedsYouSendsOnce(t *testing.T) {
	r := newRig(t)
	r.in.Parked = []Parked{{TS: ts(1), Project: "p", Ref: "item_7", Ask: "a1", Gate: "design"}, {TS: ts(1), Project: "p", Ref: "item_8", Ask: "a2", Gate: "design"}}
	if got := r.want(1, Needs); len(got.Figures.Parked) != 2 {
		t.Fatalf("parked = %+v", got.Figures.Parked)
	}
	r.want(1.1, "")
	r.in.Parked = append(r.in.Parked, Parked{TS: ts(1.2), Project: "p", Ref: "item_9", Ask: "a3"})
	r.want(1.2, Needs) // no floor on this trigger
}

func TestStopSendsOnceAfterQuiet(t *testing.T) {
	r := newRig(t)
	r.run("1", "tonight-a", 1)
	r.want(1, "")
	r.end("1", "done", 2, 1)
	r.want(2, "")
	r.want(2.1, "")
	r.want(2.2, Stopped)
	r.want(2.3, "")
	r.want(9, "")
}

func TestManualRunIsNoQueueStop(t *testing.T) {
	r := newRig(t)
	r.run("1", "by-hand", 1)
	r.pass(1)
	r.end("1", "done", 2, 1)
	r.want(2, "")
	r.want(3, "")
}

func TestReturnCoversSinceLastOpened(t *testing.T) {
	r := newRig(t)
	r.seen = at(0.1)
	r.pass(0.2)
	r.run("1", "by-hand", 0.3)
	r.end("1", "done", 0.5, 1)
	r.pass(0.6)
	r.seen = at(1.5)
	r.want(1.5, "") // 1h24 away
	r.run("2", "by-hand", 2)
	r.end("2", "done", 3, 1)
	r.pass(3)
	r.seen = at(3.6)
	first := r.want(3.6, Returned)
	if first.Figures.Total.Runs != 2 {
		t.Fatalf("runs = %d, want 2", first.Figures.Total.Runs)
	}
	r.want(3.7, "")
	if err := r.s.Open(at(3.6)); err != nil {
		t.Fatal(err)
	}
	r.run("3", "by-hand", 5)
	r.end("3", "done", 6, 1)
	r.pass(6)
	r.seen = at(7)
	if got := r.want(7, Returned); got.Figures.Total.Runs != 1 {
		t.Fatalf("runs = %d, want only the one after the opened report", got.Figures.Total.Runs)
	}
}

func TestFloorHoldsForLandings(t *testing.T) {
	r := newRig(t)
	r.run("1", "by-hand", 0.5)
	r.end("1", "done", 1, 1)
	r.land("1", "landed", 1)
	r.want(1, "")
	r.want(3.9, "")
	r.want(4, Landed)
	r.land("2", "landed", 5)
	r.want(5, "")
	r.want(7.9, "")
	r.want(8, Landed)
	r.want(13, "") // nothing new
}

func TestFirstPassSendsNothingOfThePast(t *testing.T) {
	r := &rig{t: t, s: NewStore(t.TempDir(), t.TempDir())}
	r.in.Parked = []Parked{{TS: ts(-50), Project: "p", Ref: "item_1", Ask: "old"}}
	r.want(0, "")
	r.want(1, "")
}

// AC3: the report carries the figures of the old AFK page.
func TestReportCarriesTheAFKFigures(t *testing.T) {
	r := newRig(t)
	r.run("1", "tonight-a", 1)
	r.end("1", "done", 2, 2)
	r.run("2", "tonight-b", 1)
	r.end("2", "failed", 2, 1)
	r.pass(2)
	rows, _ := r.s.Rows(time.Time{})
	f := Build(rows, at(0), at(3), Asked, Extra{
		Tokens: func([]string, time.Time) int64 { return 2_500_000 },
		Usage:  func(_, _ time.Time) []Usage { return []Usage{{"main", 80, 60}} },
		Next:   func() []Next { return []Next{{Project: "p", Item: "item_3"}} },
	})
	md := f.Markdown()
	for _, w := range []string{"| 2 | 1 | 1 | 20 min | $3.00 | 2.5M | 0 |", "| p | 0 | 0 | 2 | 1 | 1 | 20 min | $3.00 | $1.50 |", "| p | feat |", "| tonight |", "| main | 80% | 60% |", "item_3"} {
		if !strings.Contains(md, w) {
			t.Errorf("no %q in\n%s", w, md)
		}
	}
}

func TestSummaryIsTwoLinesAndMayFail(t *testing.T) {
	for _, c := range []struct {
		sum  func(string) (string, error)
		want string
	}{
		{func(string) (string, error) { return "One.\n\nTwo.\nThree.", nil }, "One.\nTwo."},
		{func(string) (string, error) { return "", errors.New("no quota") }, "0 runs, 0 landed, 1 waiting for you, 0 failed, $0.00."},
	} {
		r := newRig(t)
		r.sum = c.sum
		r.in.Parked = []Parked{{TS: ts(1), Project: "p", Ref: "item_7", Ask: "a"}}
		got := r.want(1, Needs)
		b, err := os.ReadFile(got.Path)
		if err != nil || got.Summary != c.want || !strings.Contains(string(b), c.want) {
			t.Errorf("summary = %q (%v), want %q", got.Summary, err, c.want)
		}
	}
}

func TestALandedBranchNoLongerWaits(t *testing.T) {
	park := Row{TS: ts(1), Action: Park, Project: "p", Ref: "item_5_slug", Title: "feat/a"}
	for name, after := range map[string]Row{
		"same branch, no ref": {TS: ts(2), Action: Land, Project: "p", Title: "feat/a"},
		"short ref":           {TS: ts(2), Action: Land, Project: "p", Ref: "item_5", Title: "feat/b"},
		"started again":       {TS: ts(2), Action: Start, Project: "p", Ref: "item_5"},
	} {
		if f := Build([]Row{park, after}, at(0), at(3), Asked, Extra{}); len(f.Parked) != 0 {
			t.Errorf("%s: still waiting: %+v", name, f.Parked)
		}
	}
}

// AC2: a landing keeps the time it began, and an end row can come late. The report sent in between
// does not hide them.
func TestARowLoggedAfterAReportIsInTheNext(t *testing.T) {
	for state, trigger := range map[string]string{"needs": Needs, "landed": Landed} {
		r := newRig(t)
		r.seen = at(0.1)
		r.run("1", "by-hand", 0.2)
		r.pass(0.3)
		r.seen = at(3)
		r.want(3.01, Returned)
		r.end("1", "done", 2, 1.5)
		r.land("1", state, 3) // the tap, before the report
		h := 3.1
		if trigger == Landed {
			r.want(h, "")
			h = 3.01 + Floor.Hours()
		}
		f := r.want(h, trigger).Figures
		if len(f.Landed)+len(f.Parked) != 1 || f.Total.Runs != 1 || f.Total.CostUSD != 1.5 {
			t.Errorf("%s: landed %+v, parked %+v, total %+v", state, f.Landed, f.Parked, f.Total)
		}
		r.want(h+0.1, "")
		r.seen = at(h + 2)
		if got := r.want(h+2, Returned).Figures; got.Total.Runs != 1 || len(got.Landed)+len(got.Parked) != 1 {
			t.Errorf("%s: the next return misses the late rows: %+v", state, got)
		}
	}
}

// A report does not repeat the rows logged by the pass that sent the last one.
func TestReportsDoNotShareRows(t *testing.T) {
	r := newRig(t)
	r.in.Parked = []Parked{{TS: ts(1), Project: "p", Ref: "item_7", Ask: "a1"}}
	r.want(1, Needs)
	r.in.Parked = append(r.in.Parked, Parked{TS: ts(1.2), Project: "p", Ref: "item_8", Ask: "a2"})
	if got := r.want(1.2, Needs).Figures.Parked; len(got) != 1 || got[0].Ref != "item_8" {
		t.Errorf("parked = %+v, want item_8 alone", got)
	}
}

// An outcome recorded while the inputs are read is in the report of that pass.
func TestNowIsReadAfterTheInputs(t *testing.T) {
	r := newRig(t)
	clock := at(1)
	out, err := r.s.Pass(Deps{
		Inputs: func() (Inputs, error) {
			clock = at(1.1)
			return Inputs{Parked: []Parked{{TS: ts(1.05), Project: "p", Ref: "item_7", Ask: "a"}}}, nil
		},
		OwnerSeen: func() time.Time { return time.Time{} },
		Now:       func() time.Time { return clock },
	})
	if err != nil || out == nil || len(out.Figures.Parked) != 1 {
		t.Fatalf("report = %+v (%v), want the parked item", out, err)
	}
}
