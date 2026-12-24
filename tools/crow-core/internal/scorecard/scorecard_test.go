package scorecard

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"crow-core/contract"
)

var monday = time.Date(2026, 12, 14, 0, 0, 0, 0, time.UTC)

func usd(v float64) *float64 { return &v }

func ts(day, hour int) string {
	return monday.AddDate(0, 0, day).Add(time.Duration(hour) * time.Hour).Format(time.RFC3339)
}

func event(typ, when string, data any) contract.Event {
	b, _ := json.Marshal(data)
	return contract.Event{TS: when, Type: typ, Data: b}
}

func input(runs []Run, ms ...contract.Mission) Input {
	return Input{Project: "hub", From: monday, To: monday.AddDate(0, 0, 7), Missions: ms, Runs: runs, Rule: DefaultRule,
		Events: func(string) ([]contract.Event, error) { return nil, nil }}
}

func build(t *testing.T, in Input) map[string]Kind {
	t.Helper()
	c, err := Build(in)
	if err != nil {
		t.Fatal(err)
	}
	out := map[string]Kind{}
	for _, k := range c.Kinds {
		out[k.Kind] = k
	}
	return out
}

func TestFailingKindIsFlagged(t *testing.T) {
	got := build(t, input([]Run{
		{ID: "a", Project: "hub", Kind: "review", Status: "done", Started: ts(0, 1), CostUSD: usd(1)},
		{ID: "b", Project: "hub", Kind: "review", Status: "failed", Started: ts(1, 1), CostUSD: usd(2)},
		{ID: "c", Project: "hub", Kind: "review", Status: "stopped", Started: ts(2, 1)},
		{ID: "d", Project: "hub", Kind: "build", Status: "limit", Started: ts(2, 1), CostUSD: usd(1)},
		{ID: "e", Project: "hub", Kind: "build", Status: "done", Started: ts(3, 1), CostUSD: usd(2), Resumes: "d"},
		{ID: "f", Project: "hub", Kind: "build", Status: "failed", Started: ts(3, 2)},
		{ID: "old", Project: "hub", Kind: "build", Status: "failed", Started: ts(-1, 1)},
		{ID: "next", Project: "hub", Kind: "build", Status: "failed", Started: ts(7, 0)},
		{ID: "x", Project: "other", Kind: "build", Status: "failed", Started: ts(1, 1)},
	}))
	r := got["review"]
	if r.Count != 3 || r.Done != 1 || r.Failed != 1 || r.Abandoned != 1 || *r.MeanCostUSD != 1.5 || r.CostUSD != 3 || !r.NeedsWork {
		t.Errorf("review = %+v", r)
	}
	if !strings.Contains(r.Why, "1 of 3 ended well") {
		t.Errorf("why = %q", r.Why)
	}
	// The resumed run is one unit with the run it resumes; two units are too few to flag.
	b := got["build"]
	if b.Count != 2 || b.Runs != 3 || b.Done != 1 || b.Failed != 1 || b.NeedsWork || b.MeanRounds != nil {
		t.Errorf("build = %+v", b)
	}
}

func TestManyRoundsAreFlagged(t *testing.T) {
	var ms []contract.Mission
	for _, id := range []string{"1", "2", "3"} {
		ms = append(ms, contract.Mission{ID: id, Kind: "design", Project: "hub", State: "done", Version: 3,
			Runs: []contract.Run{{Run: "r" + id, Mission: id, Version: 3, Started: ts(1, 1)}}})
	}
	d := build(t, input(nil, ms...))["design"]
	if d.Count != 3 || d.Done != 3 || *d.MeanRounds != 3 || !d.NeedsWork || !strings.Contains(d.Why, "3.0 rounds") {
		t.Errorf("design = %+v", d)
	}
}

func TestOneCorrectionOfEachSource(t *testing.T) {
	m := contract.Mission{ID: "m", Kind: "design", Project: "hub", State: "done", Version: 3, Runs: []contract.Run{
		{Run: "r1", Version: 1, Started: ts(0, 1)}, {Run: "r2", Version: 2, Started: ts(0, 3)}, {Run: "r3", Version: 3, Started: ts(0, 5)}}}
	in := input([]Run{
		{ID: "r1", Project: "hub", Mission: "m", Kind: "build", Branch: "topic", Session: "s1", Started: ts(0, 1), Status: "done"},
		{ID: "r2", Project: "hub", Mission: "m", Kind: "build", Branch: "topic", Session: "s1", Started: ts(0, 3), Status: "done"},
		{ID: "r3", Project: "hub", Mission: "m", Kind: "build", Branch: "topic", Started: ts(0, 5), Status: "done"},
		{ID: "rev", Project: "hub", Kind: "review", Branch: "topic", Started: ts(1, 1), Status: "done"},
		{ID: "fix", Project: "hub", Kind: "build", Branch: "topic", Started: ts(1, 2), Status: "done"},
	}, m)
	in.Retro = map[string]int{"s1": 1, "unrelated": 4}
	str := func(s string) *string { return &s }
	in.Events = func(string) ([]contract.Event, error) {
		var evs []contract.Event
		for i, r := range m.Runs {
			evs = append(evs, event("run_start", r.Started, contract.RunStartData{Run: r.Run, Version: i + 1}))
		}
		return append(evs,
			event("answer", ts(0, 2), contract.AnswerData{File: "answers.v1.md", Verb: "dig"}),
			event("answer", ts(0, 4), contract.AnswerData{File: "answers.v2.md", Verb: "answer", Item: str("m/v2/q1")}),
			event("answer", ts(0, 4), contract.AnswerData{File: "answers.v2.md", Verb: "answer", Item: str("m/v2/q2")}), // same round
			event("answer", ts(0, 4), contract.AnswerData{File: "answers.v2.md", Verb: "answer", Item: str("m/v2/resume-cap")}),
			event("answer", ts(0, 6), contract.AnswerData{File: "answers.v3.md", Verb: "approve"}),
		), nil
	}
	got := build(t, in)
	want := map[string]int{Dig: 1, Answer: 1, ReviewFix: 1, Retro: 1}
	if d := got["design"]; d.Corrections != 4 || !reflect.DeepEqual(d.Sources, want) {
		t.Errorf("design = %d %v, want 4 %v", d.Corrections, d.Sources, want)
	}
	if n := got["build"].Corrections + got["review"].Corrections; n != 0 {
		t.Errorf("the fix and the review took %d corrections", n)
	}
}

func TestAnswerVerbsThatCorrect(t *testing.T) {
	for verb, want := range map[string]int{"answer": 1, "pick": 1, "msg": 1, "change": 1,
		"go": 0, "ok": 0, "approve": 0, "no": 0, "abandon": 0} {
		m := contract.Mission{ID: "m", Kind: "design", Project: "hub", State: "done", Version: 3, Runs: []contract.Run{
			{Run: "r2", Version: 2, Started: ts(0, 1)}, {Run: "r3", Version: 3, Started: ts(0, 3)}}}
		in := input(nil, m)
		in.Events = func(string) ([]contract.Event, error) {
			return []contract.Event{
				event("run_start", ts(0, 1), contract.RunStartData{Run: "r2", Version: 2}),
				event("answer", ts(0, 2), contract.AnswerData{File: "answers.v2.md", Verb: verb}),
				event("run_start", ts(0, 3), contract.RunStartData{Run: "r3", Version: 3}),
				event("answer", ts(0, 4), contract.AnswerData{File: "answers.v3.md", Verb: verb}), // no round after it
			}, nil
		}
		if d := build(t, in)["design"]; d.Sources[Answer] != want || d.Corrections != want {
			t.Errorf("%s: %d %v, want %d", verb, d.Corrections, d.Sources, want)
		}
	}
}

// A person reviewed the MR: no review run on the branch, and the ledger calls the runs build.
func TestReviewFixMissionIsOneFix(t *testing.T) {
	m := contract.Mission{ID: "fix", Kind: "review-fix", Project: "hub", State: "done", Version: 2, Runs: []contract.Run{
		{Run: "f1", Version: 1, Started: ts(1, 1)}, {Run: "f2", Version: 2, Started: ts(1, 2)}}}
	got := build(t, input([]Run{
		{ID: "b", Project: "hub", Kind: "build", Branch: "topic", Started: ts(0, 1), Status: "done"},
		{ID: "f1", Project: "hub", Mission: "fix", Kind: "build", Branch: "topic", Started: ts(1, 1), Status: "done"},
		{ID: "f2", Project: "hub", Mission: "fix", Kind: "build", Branch: "topic", Started: ts(1, 2), Status: "done"},
	}, m))
	if n := got["build"].Sources[ReviewFix]; n != 1 || got["review-fix"].Corrections != 0 {
		t.Errorf("build = %+v, review-fix = %+v", got["build"], got["review-fix"])
	}
}

func TestRetroCorrections(t *testing.T) {
	dir := t.TempDir()
	b := filepath.Join(dir, "retros", "batches")
	if err := os.MkdirAll(b, 0o700); err != nil {
		t.Fatal(err)
	}
	for name, body := range map[string]string{
		"1.md": "### hub a\n- session=a account=x cwd=/w\n- signals: 2 corrections, 1 rejected\n\n### hub b\n- session=b account=x\n- signals: 1 repeated errors\n",
		"2.md": "### hub a\n- session=a account=x\n- signals: 1 corrections\n",
	} {
		if err := os.WriteFile(filepath.Join(b, name), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	got, err := RetroCorrections(dir)
	if err != nil || !reflect.DeepEqual(got, map[string]int{"a": 2}) {
		t.Errorf("got %v, %v", got, err)
	}
}

func TestLoadRule(t *testing.T) {
	p := filepath.Join(t.TempDir(), "policy.yaml")
	if r, err := LoadRule(p); err != nil || r != DefaultRule {
		t.Errorf("missing file: %+v, %v", r, err)
	}
	write := func(s string) {
		if err := os.WriteFile(p, []byte(s), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write("loop_notice: {summaries: 4}\nkind_scorecard: {min_units: 5, min_success: 0.8}\n")
	if r, err := LoadRule(p); err != nil || r != (Rule{MinUnits: 5, MinSuccess: 0.8, MaxRounds: 2}) {
		t.Errorf("got %+v, %v", r, err)
	}
	write("kind_scorecard: {min_success: 60}\n")
	if r, err := LoadRule(p); err == nil || r != DefaultRule {
		t.Errorf("bad value: %+v, %v", r, err)
	}
}

func TestWatchPostsOncePerKindAndWeek(t *testing.T) {
	var posts []string
	fail := true
	w := Watch{StateDir: t.TempDir(), Post: func(title, summary, _, _ string) error {
		if fail {
			return errors.New("down")
		}
		posts = append(posts, title+" / "+summary)
		return nil
	}}
	c := Card{Week: "2026-W51", Kinds: []Kind{
		{Project: "hub", Kind: "design", NeedsWork: true, Why: "3.0 rounds on average (the limit is 2)"}, {Project: "hub", Kind: "build"}}}
	if _, err := w.Pass(c); err == nil {
		t.Fatal("a failed post is not an error")
	}
	fail = false // a note that failed is tried again
	for range 2 {
		if _, err := w.Pass(c); err != nil {
			t.Fatal(err)
		}
	}
	if len(posts) != 1 || !strings.Contains(posts[0], "design") || !strings.Contains(posts[0], "hub") || !strings.Contains(posts[0], "3.0 rounds") {
		t.Fatalf("posts = %q", posts)
	}
	c.Week = "2026-W52"
	if _, err := w.Pass(c); err != nil || len(posts) != 2 {
		t.Errorf("next week: %d posts, %v", len(posts), err)
	}
}
