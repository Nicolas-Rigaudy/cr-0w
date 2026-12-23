package main

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"crow-core/internal/autopilot"
	"crow-core/internal/land"
	"crow-core/internal/mission"
)

// kickRig is a watch on real files, with autopilot on for project "open" and off for "shut".
type kickRig struct {
	t      *testing.T
	home   string
	env    mission.Env
	w      *kickWatch
	got    []string
	now    time.Time
	resets []time.Time
	regErr error
}

func newKickRig(t *testing.T) *kickRig {
	t.Helper()
	r := &kickRig{t: t, home: t.TempDir(), now: time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)}
	r.env = mission.Env{AsksDir: filepath.Join(r.home, "asks"), Now: time.Now}
	if err := autopilot.NewStore(r.home).Set("open", true); err != nil {
		t.Fatal(err)
	}
	var reg []land.Project
	for _, p := range []string{"open", "shut"} {
		reg = append(reg, land.Project{Name: p, Path: filepath.Join(r.home, p)})
		r.doc(p, "item_1", "Draft")
	}
	r.w = newKickWatch(r.home, r.env, func() ([]land.Project, error) { return reg, r.regErr },
		func() []time.Time { return slices.Clone(r.resets) }, func(why string) { r.got = append(r.got, why) })
	r.w.now = func() time.Time { return r.now }
	return r
}

func (r *kickRig) doc(project, name, text string) {
	r.t.Helper()
	dir := filepath.Join(r.home, project, "logics", "backlog")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		r.t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, name+".md"), []byte(text), 0o644); err != nil {
		r.t.Fatal(err)
	}
}

// look reads the sources once and checks what kicked.
func (r *kickRig) look(want ...string) {
	r.t.Helper()
	r.got = nil
	r.w.look()
	if !slices.Equal(r.got, want) {
		r.t.Fatalf("kicks %q, want %q", r.got, want)
	}
}

func (r *kickRig) ask() mission.Ask {
	r.t.Helper()
	a, err := r.env.PostAsk(mission.AskSpec{Title: "T", Question: "Q?", Options: []mission.AskOption{{Label: "Yes"}, {Label: "No"}}})
	if err != nil {
		r.t.Fatal(err)
	}
	return a
}

func (r *kickRig) answer(a mission.Ask) {
	r.t.Helper()
	if _, err := r.env.AnswerAsk(a.ID, []string{"1"}, "cli"); err != nil {
		r.t.Fatal(err)
	}
}

func TestInboxAnswerKicks(t *testing.T) { // item_527 AC3
	r := newKickRig(t)
	r.answer(r.ask())
	r.look() // answered before the start: the first tick reads it
	a := r.ask()
	r.look() // a new question frees nothing
	r.answer(a)
	r.look(kickAnswer)
	r.look()
	r.answer(r.ask()) // asked and answered between two looks
	r.look(kickAnswer)
}

func TestLandFinishedKicks(t *testing.T) { // item_527 AC3
	r := newKickRig(t)
	r.look()
	if err := land.NewStore(r.home).Record(land.Outcome{Project: "open", State: "landed"}); err != nil {
		t.Fatal(err)
	}
	r.look(kickLanded)
	r.look()
}

func TestAccountResetKicksOnce(t *testing.T) { // item_527 AC3
	r := newKickRig(t)
	r.resets = []time.Time{r.now.Add(-time.Hour), r.now.Add(10 * time.Second)}
	r.look()
	r.now = r.now.Add(5 * time.Second)
	r.look()
	r.now = r.now.Add(6 * time.Second)
	r.resets = []time.Time{r.now.Add(5 * time.Hour)} // the fresh read already names the next window
	r.look(kickReset)
	r.now = r.now.Add(2 * time.Second)
	r.look()
	r.now = r.now.Add(6 * time.Hour) // the machine slept over it
	r.look(kickReset)
}

func TestResetOfAWaitingItemKicksWithoutTheAccountsSection(t *testing.T) { // item_527 AC3
	r := newKickRig(t)
	r.look()
	at := r.now.Add(4 * time.Second)
	d := autopilot.Deps{Now: func() time.Time { return r.now }, Slots: func() (int, int, error) { return 0, 1, nil },
		Ready: func() ([]autopilot.Item, error) {
			return []autopilot.Item{{Project: "open", Ref: "item_1", Path: "/x"}}, nil
		},
		Fit: func([]autopilot.Item) ([]autopilot.Fit, error) {
			return []autopilot.Fit{{Why: "no room", At: at.Format(time.RFC3339)}}, nil
		}}
	if _, err := autopilot.Tick(autopilot.NewStore(r.home), d); err != nil {
		t.Fatal(err)
	}
	r.look()
	r.now = at.Add(time.Second)
	r.look(kickReset)
}

func TestLogicsChangeKicksForAnOpenProjectOnly(t *testing.T) { // item_527 AC3
	r := newKickRig(t)
	r.look()
	r.doc("shut", "item_2", "Ready")
	r.look()
	r.look()
	r.doc("open", "item_2", "Ready")
	r.look() // the writer may not be done
	r.doc("open", "item_3", "Ready, still writing")
	r.look()
	r.look(kickLogics)
	r.look()
	r.regErr = errors.New("registry not loaded")
	r.look()
	r.regErr = nil
	r.look()
	r.look()
}

func TestAKickStartsTheTickAtOnceAndOnceMoreAfterOneThatRuns(t *testing.T) { // item_527 AC3
	order, gate := make(chan string, 20), make(chan struct{})
	step := func(name string) func() <-chan struct{} {
		return func() <-chan struct{} {
			done := make(chan struct{})
			go func() { order <- name; close(done) }()
			return done
		}
	}
	pilot := &autopilotRun{logf: t.Logf, run: func() (autopilot.Report, error) {
		order <- "tick"
		<-gate
		return autopilot.Report{}, nil
	}}
	flow := &startFlow{steps: []func() <-chan struct{}{step("queue"), step("launches"), pilot.kick}}
	expect := func(want ...string) {
		t.Helper()
		for _, w := range want {
			select {
			case got := <-order:
				if got != w {
					t.Fatalf("%q, want %q", got, w)
				}
			case <-time.After(5 * time.Second):
				t.Fatalf("no %q", w)
			}
		}
	}
	var also []string
	kick := onKick(flow.kick, func() { also = append(also, "lands") }, func() { also = append(also, "resume") }, t.Logf)
	kick(kickAnswer)
	expect("queue", "launches", "tick")
	kick(kickLanded) // both during the tick: one more round, not two
	kick(kickReset)
	gate <- struct{}{}
	expect("queue", "launches", "tick")
	gate <- struct{}{}
	for deadline := time.Now().Add(5 * time.Second); ; time.Sleep(time.Millisecond) {
		flow.mu.Lock()
		idle := !flow.running
		flow.mu.Unlock()
		if idle {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the flow never ends")
		}
	}
	if len(order) != 0 || !slices.Equal(also, []string{"lands", "resume"}) {
		t.Fatal(len(order), also)
	}
	kick(kickLogics)
	expect("queue", "launches", "tick")
	gate <- struct{}{}
}
