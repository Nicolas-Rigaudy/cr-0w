package autopilot

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// belt is a tick rig with a fake Inbox and a clock.
type belt struct {
	st      Store
	d       Deps
	now     time.Time
	items   []Item
	asks    []AskDoc
	replies map[string]AskReply
	labels  []string
	trees   []string
	prompts []string
	busy    int // of 9 slots: one is free unless a test says so
}

func newBelt(t *testing.T, items ...Item) *belt {
	t.Helper()
	b := &belt{busy: 8, st: NewStore(t.TempDir()), now: time.Now(), items: items, replies: map[string]AskReply{}}
	b.d = Deps{
		Ready: func() ([]Item, error) { return append([]Item{}, b.items...), nil },
		Slots: func() (int, int, error) { return b.busy, 9, nil },
		Dispatch: func(_ Item, label, prompt, wt string) (Result, error) {
			b.labels, b.trees, b.prompts = append(b.labels, label), append(b.trees, wt), append(b.prompts, prompt)
			return Result{RunID: label}, nil
		},
		Now: func() time.Time { return b.now },
		PostAsk: func(a AskDoc) (string, error) {
			id := "ask" + string(rune('0'+len(b.asks)))
			b.asks = append(b.asks, a)
			b.replies[id] = AskReply{State: "open"}
			return id, nil
		},
		AskState: func(id string) (AskReply, error) { return b.replies[id], nil },
	}
	for _, it := range items {
		if err := b.st.Set(it.Project, true); err != nil {
			t.Fatal(err)
		}
	}
	return b
}

func (b *belt) tick(t *testing.T, want ...string) {
	t.Helper()
	b.labels = nil
	if rep, err := Tick(b.st, b.d); err != nil || len(rep.Skipped) > 0 {
		t.Fatalf("tick %+v: %v", rep, err)
	}
	if got := strings.Join(b.labels, ","); got != strings.Join(want, ",") {
		t.Fatalf("started %q, want %q", got, want)
	}
}

func (b *belt) reason(t *testing.T, project, ref string) string {
	t.Helper()
	p, err := PlanFor(b.st, b.d, project)
	if err != nil {
		t.Fatal(err)
	}
	for _, h := range p.Held {
		if h.Ref == ref {
			return strings.Join(h.Reasons, "; ")
		}
	}
	return ""
}

// ask writes the questions file of a round, old enough to be complete.
func (b *belt) ask(t *testing.T, project, ref string, round int, text string) {
	t.Helper()
	f := filepath.Join(b.st.prepDir(project, ref), questionsFile(round))
	if err := os.WriteFile(f, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
	old := b.now.Add(-2 * settled)
	if err := os.Chtimes(f, old, old); err != nil {
		t.Fatal(err)
	}
}

// done writes the done file of a round.
func (b *belt) done(t *testing.T, project, ref string, round int) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(b.st.prepDir(project, ref), doneFile(round)), []byte("done"), 0o644); err != nil {
		t.Fatal(err)
	}
}

// tickSkips ticks and wants each word of skips named in the skipped lines.
func (b *belt) tickSkips(t *testing.T, skips []string, want ...string) {
	t.Helper()
	b.labels = nil
	rep, err := Tick(b.st, b.d)
	got := strings.Join(rep.Skipped, "\n")
	if err != nil || got == "" {
		t.Fatalf("skipped %q: %v", got, err)
	}
	for _, s := range skips {
		if !strings.Contains(got, s) {
			t.Fatalf("skipped %q, want %q in it", got, s)
		}
	}
	if got := strings.Join(b.labels, ","); got != strings.Join(want, ",") {
		t.Fatalf("started %q, want %q", got, want)
	}
}

func TestGateUnattendedStarts(t *testing.T) { // AC1
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GateUnattended, Kind: "mech", Source: "github#12"})
	b.tick(t, "autopilot-item_1")
	dec, _ := b.st.Recent(1)
	if dec[0].Gate != GateUnattended || dec[0].Kind != "mech" || dec[0].Source != "github#12" {
		t.Fatalf("decision %+v", dec[0])
	}
	if strings.Contains(b.prompts[0], "questions.v") {
		t.Fatal("an unattended run is told to ask")
	}
}

func TestGateOwnerAndUnknownNeverStart(t *testing.T) { // AC1, AC3
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GateOwner}, Item{Project: "a", Ref: "item_2", Gate: "perp"},
		Item{Project: "a", Ref: "item_3", Gate: GateOwner, Held: []string{"owner gate"}})
	_ = b.st.Touch(b.now)
	b.tick(t)
	b.tick(t)
	if len(b.asks) != 0 || b.reason(t, "a", "item_1") != "owner gate" || b.reason(t, "a", "item_2") != "unknown gate: perp" ||
		b.reason(t, "a", "item_3") != "owner gate" {
		t.Fatalf("asks %+v", b.asks)
	}
}

func TestGatePrepParksAndResumesOnItsBranch(t *testing.T) { // AC1, AC2
	b := newBelt(t, Item{Project: "a", Ref: "item_1_x", Title: "One", Gate: GatePrep},
		Item{Project: "a", Ref: "item_2"}, Item{Project: "a", Ref: "item_3"}, Item{Project: "a", Ref: "item_4"})
	b.tick(t, "autopilot-item_1_x")
	if !strings.Contains(b.prompts[0], questionsFile(1)) {
		t.Fatalf("prompt:\n%s", b.prompts[0])
	}
	b.ask(t, "a", "item_1_x", 1, "1. Blue or red?")
	if open, _ := b.st.Unfinished("a", "autopilot-item_1_x"); !open {
		t.Fatal("a run that asked may land before its ask is posted")
	}
	b.items[0].Held = []string{"own work on unlanded branch mission/item-1-autopilot"}
	b.tick(t, "autopilot-item_2") // parked: the belt moves on
	b.tick(t, "autopilot-item_3")
	if len(b.asks) != 1 {
		t.Fatalf("%d asks, want one", len(b.asks))
	}
	doc, _ := os.ReadFile(b.asks[0].Attach[0])
	if !strings.Contains(string(doc), "Blue or red?") || !strings.Contains(string(doc), "item_1_x") {
		t.Fatalf("doc %s", doc)
	}
	if got := b.reason(t, "a", "item_1_x"); got != "prep: waits for the answer to ask ask0" {
		t.Fatal(got)
	}
	b.replies["ask0"] = AskReply{State: "answered", Text: "Blue, then merge and push"}

	b.items[0].Held = append(b.items[0].Held, "needs item_9: Ready on main")
	if got := b.reason(t, "a", "item_1_x"); got != "needs item_9: Ready on main" {
		t.Fatal(got) // other holds still count
	}
	b.items[0].Held = b.items[0].Held[:1]
	b.items[0], b.items[3] = b.items[3], b.items[0] // even last in order, an answered item goes first
	b.tick(t, "autopilot-item_1_x-r2")
	n := len(b.trees) - 1
	if b.trees[n] != b.trees[0] {
		t.Fatalf("worktree %s, want %s", b.trees[n], b.trees[0])
	}
	ans := filepath.Join(b.st.prepDir("a", "item_1_x"), answersFile(1))
	if got, _ := os.ReadFile(ans); !strings.Contains(string(got), "Blue") || !strings.Contains(b.prompts[n], ans) {
		t.Fatalf("answers %q prompt:\n%s", got, b.prompts[n])
	}
	if strings.Contains(b.prompts[n], "merge and push") {
		t.Fatal("the owner's words are in the prompt: crow-runs would refuse it")
	}
	if open, _ := b.st.Unfinished("a", "autopilot-item_1_x-r2"); !open {
		t.Fatal("a round without questions or a done file may land")
	}
	b.done(t, "a", "item_1_x", 2)
	for l, want := range map[string]bool{"autopilot-item_1_x": true, "autopilot-item_1_x-r2": false, "autopilot-item_2": false} {
		if got, _ := b.st.Unfinished("a", l); got != want {
			t.Fatalf("Unfinished(%s) = %v", l, got)
		}
	}
	b.tick(t, "autopilot-item_4") // the resumed item is not started a third time
	b.tick(t)
}

func TestPrepAsksOfOneTickAreOneDoc(t *testing.T) {
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GatePrep}, Item{Project: "b", Ref: "item_2", Gate: GatePrep})
	b.busy = 7 // one free for each project
	b.tick(t, "autopilot-item_1", "autopilot-item_2")
	b.ask(t, "a", "item_1", 1, "first?")
	b.ask(t, "b", "item_2", 1, "second?")
	_ = b.st.Set("b", false) // off: its questions still go out, it does not resume
	b.tick(t)
	doc, _ := os.ReadFile(b.asks[0].Attach[0])
	if len(b.asks) != 1 || b.asks[0].Project != "" || !strings.Contains(string(doc), "first?") || !strings.Contains(string(doc), "second?") {
		t.Fatalf("asks %+v doc %s", b.asks, doc)
	}
	b.replies["ask0"] = AskReply{State: "answered", Text: "item_1: yes. Item 2: no"}
	b.tick(t, "autopilot-item_1-r2")
	_ = b.st.Set("b", true)
	b.tick(t, "autopilot-item_2-r2")
}

func TestPrepWaitsForAWholeFileAndADroppedAskStays(t *testing.T) {
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GatePrep})
	b.tick(t, "autopilot-item_1")
	b.ask(t, "a", "item_1", 1, "x?")
	f := filepath.Join(b.st.prepDir("a", "item_1"), questionsFile(1))
	_ = os.Chtimes(f, b.now, b.now)
	b.tick(t)
	if len(b.asks) != 0 {
		t.Fatal("asked while the file was being written")
	}
	b.now = b.now.Add(2 * settled)
	b.tick(t)
	b.replies["ask0"] = AskReply{State: "dropped"}
	b.tick(t)
	if got := b.reason(t, "a", "item_1"); len(b.asks) != 1 || got != "prep: its ask was dropped" {
		t.Fatalf("%s, %d asks", got, len(b.asks))
	}
}

func TestGateLiveWaitsForPresenceAndAYes(t *testing.T) { // AC1
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GateLive}, Item{Project: "a", Ref: "item_2"},
		Item{Project: "a", Ref: "item_3", Gate: GateLive})
	b.tick(t, "autopilot-item_2") // away: no row, the belt moves on
	if len(b.asks) != 0 || b.reason(t, "a", "item_1") != "live: asks once you are in Nest" {
		t.Fatalf("asks %+v", b.asks)
	}
	_ = b.st.Touch(b.now)
	b.tick(t)
	b.tick(t)
	if len(b.asks) != 1 || len(b.asks[0].Options) != 2 { // one open row per project
		t.Fatalf("asks %+v", b.asks)
	}
	b.now = b.now.Add(OwnerWindow + time.Minute)
	b.replies["ask0"] = AskReply{State: "answered", Text: "Start now (note: laptop only)", Picks: []int{1}, At: b.now}
	b.tick(t) // said yes away from Nest
	if got := b.reason(t, "a", "item_1"); got != "live: starts when you are in Nest" {
		t.Fatal(got)
	}
	_ = b.st.Touch(b.now)
	b.tick(t, "autopilot-item_1") // the same tick offers item_3
	yes := filepath.Join(b.st.prepDir("a", "item_1"), "yes.md")
	if got, _ := os.ReadFile(yes); !strings.Contains(string(got), "laptop only") || !strings.Contains(b.prompts[len(b.prompts)-1], yes) {
		t.Fatalf("the owner's note is lost: %q", got)
	}
	b.replies["ask1"] = AskReply{State: "answered", Picks: []int{2}, At: b.now}
	b.tick(t)
	if got := b.reason(t, "a", "item_3"); len(b.asks) != 2 || got != "live: you said not now" {
		t.Fatalf("%s, %d asks", got, len(b.asks))
	}
	b.now = b.now.Add(liveAgain)
	_ = b.st.Touch(b.now)
	b.tick(t)
	if len(b.asks) != 3 {
		t.Fatalf("%d asks after the pause", len(b.asks))
	}
}

func TestLiveYesExpires(t *testing.T) {
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GateLive})
	_ = b.st.Touch(b.now)
	b.tick(t)
	b.replies["ask0"] = AskReply{State: "answered", Picks: []int{1}, At: b.now}
	b.now = b.now.Add(OwnerWindow)
	b.tick(t)
	if got := b.reason(t, "a", "item_1"); got != "live: your yes is too old, asks again once you are in Nest" {
		t.Fatal(got)
	}
	_ = b.st.Touch(b.now)
	b.tick(t) // back in Nest: a new row, no start on the old yes
	if len(b.asks) != 2 {
		t.Fatalf("%d asks", len(b.asks))
	}
	b.replies["ask1"] = AskReply{State: "answered", Picks: []int{1}, At: b.now}
	b.tick(t, "autopilot-item_1")
}

func TestLiveNotNowCountsFromTheAnswer(t *testing.T) {
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GateLive})
	_ = b.st.Touch(b.now)
	b.tick(t)
	b.now = b.now.Add(liveAgain - time.Hour) // the row stayed open for hours
	b.replies["ask0"] = AskReply{State: "answered", Picks: []int{2}, At: b.now}
	b.tick(t)
	b.now = b.now.Add(2 * time.Hour)
	_ = b.st.Touch(b.now)
	b.tick(t)
	if len(b.asks) != 1 {
		t.Fatal("asked again two hours after not now")
	}
	b.now = b.now.Add(liveAgain)
	_ = b.st.Touch(b.now)
	b.tick(t)
	if len(b.asks) != 2 {
		t.Fatal("never asked again")
	}
}

func TestLiveDroppedRowPausesFromTheDrop(t *testing.T) {
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GateLive})
	_ = b.st.Touch(b.now)
	b.tick(t)
	b.replies["ask0"] = AskReply{State: "dropped"} // carries no time
	b.tick(t)
	for range 2 { // the pause must not slide with each tick
		b.now = b.now.Add(liveAgain / 2)
		_ = b.st.Touch(b.now)
		b.tick(t)
	}
	if len(b.asks) != 2 {
		t.Fatalf("%d asks after the pause", len(b.asks))
	}
}

func TestSaysYes(t *testing.T) {
	for text, want := range map[string]bool{"yes": true, "Yes.": true, "Other: yes": true, "start now": true, "OK!": true,
		"Yes, start now": true, "no": false, "yes, but tomorrow": false, "not now": false, "": false} {
		if got := saysYes(AskReply{Text: text}); got != want {
			t.Errorf("%q = %v", text, got)
		}
	}
	if saysYes(AskReply{Text: "yes", Picks: []int{2}}) {
		t.Error("option 2 is not now")
	}
}

func TestOneFailedAskHoldsItsItemOnly(t *testing.T) {
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GatePrep}, Item{Project: "b", Ref: "item_2", Gate: GatePrep},
		Item{Project: "a", Ref: "item_3"}, Item{Project: "b", Ref: "item_4"}, Item{Project: "b", Ref: "item_5"})
	b.busy = 7 // one free for each project
	b.tick(t, "autopilot-item_1", "autopilot-item_2")
	b.ask(t, "a", "item_1", 1, "bad?")
	b.ask(t, "b", "item_2", 1, "good?")
	post := b.d.PostAsk
	b.d.PostAsk = func(q AskDoc) (string, error) {
		if doc, _ := os.ReadFile(q.Attach[0]); strings.Contains(string(doc), "bad?") {
			return "", errors.New("inbox refuses")
		}
		return post(q)
	}
	b.tickSkips(t, []string{"a item_1: inbox refuses"}, "autopilot-item_3", "autopilot-item_4")
	if len(b.asks) != 1 || b.asks[0].Project != "b" {
		t.Fatalf("asks %+v", b.asks)
	}
	if docs, _ := filepath.Glob(filepath.Join(b.st.dir(), "prep", "*.md")); len(docs) != 1 {
		t.Fatalf("a failed ask left its doc: %v", docs)
	}
	b.d.PostAsk = post
	b.d.AskState = func(string) (AskReply, error) { return AskReply{}, errors.New("unreadable") }
	b.tickSkips(t, []string{"ask ask0: unreadable"}, "autopilot-item_5")
	if got := b.reason(t, "b", "item_2"); got != "prep: waits for the answer to ask ask0" {
		t.Fatal(got)
	}
}

func TestFailedLiveAskLeavesTheBeltRunning(t *testing.T) {
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GateLive}, Item{Project: "a", Ref: "item_2"}, Item{Project: "b", Ref: "item_3"})
	b.busy = 7 // one free for each project
	_ = b.st.Touch(b.now)
	b.d.PostAsk = func(AskDoc) (string, error) { return "", errors.New("inbox refuses") }
	b.tickSkips(t, []string{"a live ask: inbox refuses"}, "autopilot-item_2", "autopilot-item_3")
}

func TestAnAnswerResumesOnlyTheItemsItNames(t *testing.T) {
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GatePrep}, Item{Project: "b", Ref: "item_12", Gate: GatePrep})
	b.busy = 7 // one free for each project
	b.tick(t, "autopilot-item_1", "autopilot-item_12")
	b.ask(t, "a", "item_1", 1, "first?")
	b.ask(t, "b", "item_12", 1, "second?")
	b.tick(t)
	b.replies["ask0"] = AskReply{State: "answered", Text: "item_12: 1 blue"}
	b.tick(t, "autopilot-item_12-r2")
	if open, _ := b.st.Unfinished("a", "autopilot-item_1"); !open {
		t.Fatal("an item without its answer may land")
	}
	b.tick(t) // its questions go out again, alone
	doc, _ := os.ReadFile(b.asks[len(b.asks)-1].Attach[0])
	if len(b.asks) != 2 || !strings.Contains(string(doc), "first?") || strings.Contains(string(doc), "second?") {
		t.Fatalf("%d asks, doc %s", len(b.asks), doc)
	}
	b.replies["ask1"] = AskReply{State: "answered", Text: "red"}
	b.tick(t, "autopilot-item_1-r2")
}

func TestAnswersNamesTheItem(t *testing.T) {
	a, z, c := &parked{Project: "app", Ref: "item_007_x"}, &parked{Project: "web-app", Ref: "item_007_y"}, &parked{Project: "app", Ref: "item_070"}
	group := []*parked{a, z, c}
	for text, want := range map[string]string{
		"app item_007: yes":                  "a",
		"web-app item 7: yes":                "z",
		"item_007: yes":                      "", // two projects share the number
		"item_70: yes; app, item_007_x: no":  "ac",
		"yes to all":                         "",
		"1 blue, 7 red":                      "",
		"web-app/item-007 no, item_0701 yes": "z",
	} {
		got := ""
		for i, p := range group {
			if answers(text, p, group) {
				got += string("azc"[i])
			}
		}
		if got != want {
			t.Errorf("%q names %q, want %q", text, got, want)
		}
	}
}

func TestAnEmptyQuestionsFileIsAsked(t *testing.T) {
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GatePrep})
	b.tick(t, "autopilot-item_1")
	b.ask(t, "a", "item_1", 1, "")
	b.tick(t)
	if len(b.asks) != 1 {
		t.Fatal("an empty questions file is stuck")
	}
	if doc, _ := os.ReadFile(b.asks[0].Attach[0]); !strings.Contains(string(doc), "empty questions file") {
		t.Fatalf("doc %s", doc)
	}
	b.replies["ask0"] = AskReply{State: "answered", Text: "finish it"}
	b.tick(t, "autopilot-item_1-r2")
}

func TestNoStartWithoutARecord(t *testing.T) {
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GatePrep}, Item{Project: "b", Ref: "item_2"})
	block := b.st.parkedFile() + ".tmp" // a folder there makes each save fail
	if err := os.MkdirAll(block, 0o755); err != nil {
		t.Fatal(err)
	}
	b.tickSkips(t, []string{"item_1: not started"}, "autopilot-item_2")
	if err := os.Remove(block); err != nil {
		t.Fatal(err)
	}
	ok := b.d.Dispatch
	b.d.Dispatch = func(Item, string, string, string) (Result, error) { return Result{}, errors.New("refused") }
	b.tickSkips(t, []string{"item_1: refused"})
	b.d.Dispatch = ok
	b.tick(t, "autopilot-item_1")                     // a refused start is tried again as round 1
	if err := os.Remove(b.st.Decisions); err != nil { // cut before the decision was written
		t.Fatal(err)
	}
	b.items = b.items[:1]
	b.tick(t)
}

func TestALiveStartIsNotRepeatedWithoutItsDecision(t *testing.T) {
	b := newBelt(t, Item{Project: "a", Ref: "item_1", Gate: GateLive})
	_ = b.st.Touch(b.now)
	b.tick(t)
	b.replies["ask0"] = AskReply{State: "answered", Picks: []int{1}, At: b.now}
	b.tick(t, "autopilot-item_1")
	if err := os.Remove(b.st.Decisions); err != nil { // cut before the decision was written
		t.Fatal(err)
	}
	b.tick(t)
	if got := b.reason(t, "a", "item_1"); got != "autopilot started it already" {
		t.Fatal(got)
	}
}
