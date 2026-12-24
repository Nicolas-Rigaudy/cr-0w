package autopilot

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
)

// sweepYard is a yard with full normal accounts: an item fits only when it names the ask-first one.
func sweepYard(t *testing.T, items ...Item) (y *yard, asks *[]AskDoc, reply *AskReply, sw *[]Sweep) {
	t.Helper()
	y = newYard(t, "2026-12-15 21:30", 2, items...)
	y.fit = func(it Item) Fit { return Fit{OK: it.Account == "shared", Why: "full"} }
	asks, reply = &[]AskDoc{}, &AskReply{State: "open"}
	y.d.PostAsk = func(a AskDoc) (string, error) {
		*asks = append(*asks, a)
		return "a1", nil
	}
	y.d.AskState = func(string) (AskReply, error) { return *reply, nil }
	sw = &[]Sweep{{Account: "shared", Policy: "ask-first", Kind: "weekly", Until: y.now.Add(11 * time.Hour), Left: 60, Slots: 3, Ask: true}}
	y.d.Sweeps = func() ([]Sweep, error) { return slices.Clone(*sw), nil }
	return
}

func TestAnAskFirstAccountGetsOneAskPerResetAndNothingRunsWithoutAYes(t *testing.T) {
	for name, r := range map[string]AskReply{"open": {State: "open"}, "no": {State: "answered", Picks: []int{2}},
		"dropped": {State: "dropped"}, "other words": {State: "answered", Text: "yes, but tomorrow"}} {
		y, asks, reply, sw := sweepYard(t, backlog("a", "personal", 6)...)
		for range 4 {
			y.tick(t)
			*reply = r
			y.now = y.now.Add(time.Hour)
			(*sw)[0].Until = (*sw)[0].Until.Add(time.Minute) // cdx moves the time a little
		}
		if len(*asks) != 1 || len(y.starts) != 0 {
			t.Errorf("%s: %d asks, started %v", name, len(*asks), y.starts)
		}
		(*sw)[0].Until = (*sw)[0].Until.Add(7 * 24 * time.Hour)
		y.tick(t)
		if len(*asks) != 2 {
			t.Errorf("%s: the next reset got no ask", name)
		}
	}
}

func TestAYesStartsTheOfferedItemsUntilTheReset(t *testing.T) {
	y, asks, reply, sw := sweepYard(t, backlog("a", "personal", 6)...)
	y.max = 0
	y.tick(t)
	q := (*asks)[0]
	if want := "shared has 60% left until its reset at Wed 08:30: run 4 items?"; q.Title != want || q.Recommend != 1 {
		t.Fatalf("ask %+v", q)
	}
	*reply = AskReply{State: "answered", Picks: []int{1}}
	y.tick(t)
	if len(y.starts) != 3 { // the slots of the account
		t.Fatalf("started %v", y.starts)
	}
	y.now = y.now.Add(time.Hour)
	y.tick(t)
	y.now = y.now.Add(time.Hour)
	y.tick(t)
	if !slices.Equal(y.starts, []string{"item_a0", "item_a1", "item_a2", "item_a3"}) {
		t.Fatalf("started %v", y.starts)
	}
	past, _ := y.st.Recent(1)
	if !strings.Contains(past[0].Reason, "you said yes to the reset sweep of shared") {
		t.Fatalf("reason %q", past[0].Reason)
	}

	y, _, reply, sw = sweepYard(t, backlog("a", "personal", 2)...)
	y.tick(t)
	*reply = AskReply{State: "answered", Picks: []int{1}}
	y.now = (*sw)[0].Until // the yes came too late
	y.tick(t)
	if len(y.starts) != 0 {
		t.Fatalf("started after the reset: %v", y.starts)
	}
}

func TestTheSweepAskKeepsTheGatesAndTheHours(t *testing.T) {
	items := backlog("a", "personal", 3)
	items[0].Gate, items[1].Held = GateLive, []string{"waits for item_9"}
	items[2].Ref, items[2].Title = "item_7_demo", "Clean the logs"
	items = append(items, backlog("w", "work", 1)...) // 21:30 is outside work hours
	y, asks, _, sw := sweepYard(t, items...)
	(*sw)[0].Ask = false
	y.tick(t)
	if len(*asks) != 0 {
		t.Fatal("asked before the last 12 hours")
	}
	(*sw)[0].Ask = true
	y.tick(t)
	if len(*asks) != 1 || !strings.Contains((*asks)[0].Title, "run 1 item?") || !strings.Contains((*asks)[0].Summary, "- Clean the logs (a, item_7)") {
		t.Fatalf("asks %+v", *asks)
	}
}

func TestAFailedAskGoesOutAgainAndAFailedReadingStopsNothing(t *testing.T) {
	y, asks, _, _ := sweepYard(t, backlog("a", "personal", 1)...)
	post := y.d.PostAsk
	y.d.PostAsk = func(AskDoc) (string, error) { return "", errors.New("no inbox") }
	if rep := y.tick(t); len(rep.Skipped) != 1 {
		t.Fatalf("skipped %v", rep.Skipped)
	}
	y.d.PostAsk = post
	y.tick(t)
	if len(*asks) != 1 {
		t.Fatalf("%d asks", len(*asks))
	}
	y.d.Sweeps = func() ([]Sweep, error) { return nil, errors.New("cdx") }
	y.fit = func(Item) Fit { return Fit{OK: true} }
	if rep := y.tick(t); len(rep.Started) != 1 || len(rep.Skipped) != 1 {
		t.Fatalf("report %+v", rep)
	}
}

func TestASweepOfANormalAccountAddsItsSlotWithoutAnAsk(t *testing.T) {
	y, asks, _, sw := sweepYard(t, backlog("a", "personal", 6)...)
	*sw = []Sweep{{Account: "main", Policy: "use", Kind: "weekly", Until: y.now.Add(time.Hour), Slots: 1}}
	y.fit = func(Item) Fit { return Fit{OK: true} }
	y.tick(t)
	if len(y.starts) != 3 || len(*asks) != 0 {
		t.Fatalf("started %v, %d asks", y.starts, len(*asks))
	}
}
