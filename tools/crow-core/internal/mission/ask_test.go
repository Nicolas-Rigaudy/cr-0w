package mission

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

type sent struct {
	s    AskSession
	text string
}

// askEnv is a mission env whose deliveries are recorded instead of run.
func askEnv(t *testing.T, fail error) (Env, *[]sent) {
	t.Helper()
	env, _ := newEnv(t)
	env.AsksDir = filepath.Join(t.TempDir(), "asks")
	got := &[]sent{}
	env.Deliver = func(s AskSession, text string) error {
		*got = append(*got, sent{s, text})
		return fail
	}
	return env, got
}

func postOne(t *testing.T, env Env, s AskSession) Ask {
	t.Helper()
	a, err := env.PostAsk(AskSpec{Title: "Theme", Question: "Which palette?", Project: "cr-0w", Session: s,
		Options: []AskOption{{Label: "Amber", Description: "warm"}, {Label: "Teal"}}, Recommend: 1})
	if err != nil {
		t.Fatal(err)
	}
	return a
}

func TestPostAskIsAnInboxRow(t *testing.T) {
	env, _ := askEnv(t, nil)
	src := filepath.Join(t.TempDir(), "board.png")
	if err := os.WriteFile(src, []byte("png"), 0o600); err != nil {
		t.Fatal(err)
	}
	a, err := env.PostAsk(AskSpec{Title: "Theme", Question: "Which palette?", Attachments: []string{src}})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(src); err != nil { // the vault file moves: the row keeps its copy
		t.Fatal(err)
	}
	items, err := env.Inbox(false)
	if err != nil {
		t.Fatal(err)
	}
	var row *int
	for k, it := range items {
		if it.ID == AskPrefix+a.ID {
			row = &k
		}
	}
	if row == nil {
		t.Fatalf("no ask row in %+v", items)
	}
	it := items[*row]
	if it.Kind != "ask" || it.Source != "ask" || it.State != "open" || it.Ask != "Theme: Which palette?" {
		t.Fatalf("row %+v", it)
	}
	if len(it.Artifacts) != 1 {
		t.Fatalf("artifacts %v", it.Artifacts)
	}
	if b, err := os.ReadFile(it.Artifacts[0]); err != nil || string(b) != "png" {
		t.Fatalf("attachment copy: %q %v", b, err)
	}
	d, err := env.InboxShow(a.ID[:8])
	if err == nil {
		t.Fatalf("an ask prefix without ask/ is not a row id: %+v", d.Item)
	}
	if d, err = env.InboxShow(AskPrefix + a.ID); err != nil || len(d.Questions) != 1 {
		t.Fatalf("show %+v %v", d, err)
	}
}

func TestChildAskNamesTheChildAndAnswersIt(t *testing.T) {
	env, got := askEnv(t, nil)
	child := AskSession{Account: "acct", Pid: 77}
	a, err := env.PostAsk(AskSpec{Title: "Layout", Question: "Grid or list?", Child: "c-12", Session: child,
		Options: []AskOption{{Label: "Grid"}, {Label: "List"}}})
	if err != nil {
		t.Fatal(err)
	}
	items, err := env.Inbox(false)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, it := range items {
		if it.ID == AskPrefix+a.ID {
			found = strings.HasPrefix(it.Ask, "For child c-12: ")
		}
	}
	if !found {
		t.Fatalf("no row naming the child in %+v", items)
	}
	if _, err := env.AnswerAsk(a.ID, []string{"1"}, "nest"); err != nil {
		t.Fatal(err)
	}
	if len(*got) != 1 || (*got)[0].s != child || !strings.Contains((*got)[0].text, "Grid") {
		t.Fatalf("pick did not reach the child: %+v", *got)
	}
}

func TestPostAskRefusesBadSpecs(t *testing.T) {
	env, _ := askEnv(t, nil)
	for _, s := range []AskSpec{
		{Question: "q"},
		{Title: "t"},
		{Title: "t", Question: "q", Recommend: 1},
		{Title: "t", Question: "q", Options: []AskOption{{Label: " "}}},
		{Title: "t", Question: "q", Attachments: []string{"/no/such/file"}},
	} {
		if _, err := env.PostAsk(s); !errors.Is(err, ErrInvalid) {
			t.Errorf("%+v: %v", s, err)
		}
	}
}

func TestAnswerDeliversToTheAskingSessionWithoutLabel(t *testing.T) {
	env, got := askEnv(t, nil)
	s := AskSession{Account: "acct", Pid: 4242}
	a := postOne(t, env, s)
	res, err := env.InboxReply(AskPrefix+a.ID, Reply{Verb: "answer", Surface: "nest", Words: []string{"2"}})
	if err != nil || res.State != "answered" {
		t.Fatalf("%+v %v", res, err)
	}
	if len(*got) != 1 || (*got)[0].s != s {
		t.Fatalf("deliveries %+v", *got)
	}
	text := (*got)[0].text
	if !strings.Contains(text, "Teal") || strings.HasPrefix(strings.TrimSpace(text), "[") {
		t.Fatalf("text %q: want the option label and no leading [label]", text)
	}
	if args := CdxSendArgs(s); slices.Contains(args, "--from") || !slices.Equal(args, []string{"send", "acct", "--pid", "4242", "--stdin"}) {
		t.Fatalf("argv %v", args)
	}
	b, _ := env.FindAsk(a.ID)
	if b.Answer == nil || !slices.Equal(b.Answer.Picks, []int{2}) || b.Delivery == nil || b.Delivery.State != "sent" {
		t.Fatalf("record %+v %+v", b.Answer, b.Delivery)
	}
	open, _ := env.Inbox(false)
	for _, it := range open {
		if it.ID == AskPrefix+a.ID {
			t.Fatal("answered ask still open")
		}
	}
	if _, err := env.AnswerAsk(a.ID, []string{"1"}, "cli"); !errors.Is(err, ErrConflict) {
		t.Fatalf("second answer: %v", err)
	}
}

func TestClosedSessionKeepsTheAnswerForWait(t *testing.T) {
	env, _ := askEnv(t, errors.New("Session acct did not answer"))
	a := postOne(t, env, AskSession{Account: "acct", Pid: 1})
	go func() {
		time.Sleep(30 * time.Millisecond)
		if _, err := env.AnswerAsk(a.ID, []string{"amber"}, "nest"); err != nil {
			t.Error(err)
		}
	}()
	w, err := env.WaitAsk(a.ID[:10], time.Second, 5*time.Millisecond)
	if err != nil {
		t.Fatal(err)
	}
	if w.State != "answered" || w.Answer.Text != "amber" || !slices.Equal(w.Answer.Picks, []int{1}) {
		t.Fatalf("%+v", w.Answer)
	}
	if w.Delivery == nil || w.Delivery.State != "kept" || w.Delivery.Error == "" {
		t.Fatalf("delivery %+v", w.Delivery)
	}
}

func TestNoSessionKeepsTheAnswer(t *testing.T) {
	env, got := askEnv(t, nil)
	a := postOne(t, env, AskSession{})
	b, err := env.AnswerAsk(a.ID, []string{"1"}, "cli")
	if err != nil || len(*got) != 0 || b.Delivery.State != "kept" {
		t.Fatalf("%+v %v %v", b.Delivery, *got, err)
	}
}

func TestAnswerChecksOptions(t *testing.T) {
	env, _ := askEnv(t, nil)
	a := postOne(t, env, AskSession{})
	for _, w := range []string{"1,2", "3", "purple"} {
		if _, err := env.AnswerAsk(a.ID, []string{w}, "cli"); !errors.Is(err, ErrInvalid) {
			t.Errorf("%q: %v", w, err)
		}
	}
	o, err := env.PostAsk(AskSpec{Title: "t", Question: "q", Other: true, Multi: true,
		Options: []AskOption{{Label: "A"}, {Label: "B"}}})
	if err != nil {
		t.Fatal(err)
	}
	if b, err := env.AnswerAsk(o.ID, []string{"something else"}, "cli"); err != nil || b.Answer.Text != "something else" {
		t.Fatalf("other: %+v %v", b.Answer, err)
	}
}

func TestCancelEndsWaitAndHideCancels(t *testing.T) {
	env, got := askEnv(t, nil)
	a := postOne(t, env, AskSession{Account: "x", Pid: 2})
	if _, err := env.Hide(AskPrefix+a.ID, "nest"); err != nil {
		t.Fatal(err)
	}
	w, err := env.WaitAsk(a.ID, time.Second, time.Millisecond)
	if err != nil || w.State != "dropped" || len(*got) != 0 {
		t.Fatalf("%+v %v", w, err)
	}
	b := postOne(t, env, AskSession{})
	if _, err := env.WaitAsk(b.ID, 10*time.Millisecond, time.Millisecond); !errors.Is(err, ErrConflict) {
		t.Fatalf("timeout: %v", err)
	}
}

// TestAnswerAskCardsSendsEveryPickAndNote: a 6-option multi pick with notes, Other and a
// general note reaches the asking session whole (item_349 AC2).
func TestAnswerAskCardsSendsEveryPickAndNote(t *testing.T) {
	env, got := askEnv(t, nil)
	opts := []AskOption{{Label: "Stale worktrees"}, {Label: "Render folder size"}, {Label: "Expiring logins"},
		{Label: "Overdue open threads"}, {Label: "Unpushed branches"}, {Label: "Disk"}}
	a, err := env.PostAsk(AskSpec{Title: "Health", Question: "Which checks?", Options: opts, Recommend: 1,
		Multi: true, Other: true, Session: AskSession{Account: "acct", Pid: 7}})
	if err != nil {
		t.Fatal(err)
	}
	b, err := env.AnswerAskCards(a.ID, AskCards{Picks: []AskPick{{Option: 1, Note: " 30 days,  not 14 "}, {Option: 3},
		{Option: 4, Note: "only threads tagged #due"}}, Other: "Vault sync conflicts", Note: "Keep it under a minute."}, "nest")
	if err != nil {
		t.Fatal(err)
	}
	want := "Stale worktrees (note: 30 days, not 14); Expiring logins; Overdue open threads (note: only threads tagged #due); Other: Vault sync conflicts. Note: Keep it under a minute."
	if b.State != "answered" || b.Answer.Text != want || !slices.Equal(b.Answer.Picks, []int{1, 3, 4}) {
		t.Fatalf("answer %+v", b.Answer)
	}
	if !slices.Equal(b.Answer.PickNotes, []string{"30 days, not 14", "", "only threads tagged #due"}) || b.Answer.Other != "Vault sync conflicts" {
		t.Fatalf("notes %+v", b.Answer)
	}
	if len(*got) != 1 || !strings.Contains((*got)[0].text, want) {
		t.Fatalf("sent %+v", *got)
	}
	if _, err := env.AnswerAskCards(a.ID, AskCards{Picks: []AskPick{{Option: 2}}}, "nest"); !errors.Is(err, ErrConflict) {
		t.Fatalf("second answer: %v", err)
	}
}

// TestAnswerAskCardsChecksTheAsk refuses picks the ask does not allow.
func TestAnswerAskCardsChecksTheAsk(t *testing.T) {
	env, _ := askEnv(t, nil)
	a := postOne(t, env, AskSession{}) // two options, one pick, no Other flag: "none of these" still allowed (item_469)
	for name, c := range map[string]AskCards{
		"empty":     {Note: "just a note"},
		"range":     {Picks: []AskPick{{Option: 3}}},
		"twice":     {Picks: []AskPick{{Option: 1}, {Option: 1}}},
		"multi":     {Picks: []AskPick{{Option: 1}, {Option: 2}}},
		"pickOther": {Picks: []AskPick{{Option: 1}}, Other: "x"},
	} {
		if _, err := env.AnswerAskCards(a.ID, c, "nest"); !errors.Is(err, ErrInvalid) {
			t.Fatalf("%s: %v", name, err)
		}
	}
	b, err := env.AnswerAskCards(a.ID, AskCards{Picks: []AskPick{{Option: 2, Note: "darker"}}}, "nest")
	if err != nil || b.Answer.Text != "Teal (note: darker)" {
		t.Fatalf("%+v %v", b.Answer, err)
	}
}

// TestAsksStampMovesOnEveryAskWrite: posting, cancelling or answering an ask changes the
// stamp the serve cache keys on.
func TestAsksStampMovesOnEveryAskWrite(t *testing.T) {
	env, _ := askEnv(t, nil)
	empty, err := env.AsksStamp()
	if err != nil || empty != "" {
		t.Fatalf("no asks dir: %q %v", empty, err)
	}
	a := postOne(t, env, AskSession{})
	posted, _ := env.AsksStamp()
	if posted == empty {
		t.Fatal("post kept the stamp")
	}
	if again, _ := env.AsksStamp(); again != posted {
		t.Fatalf("stamp moved with no write: %q %q", posted, again)
	}
	if _, err := env.CancelAsk(a.ID, "cli"); err != nil {
		t.Fatal(err)
	}
	if dropped, _ := env.AsksStamp(); dropped == posted {
		t.Fatal("cancel kept the stamp")
	}
	b := postOne(t, env, AskSession{})
	before, _ := env.AsksStamp()
	if _, err := env.AnswerAsk(b.ID, []string{"2"}, "cli"); err != nil {
		t.Fatal(err)
	}
	if after, _ := env.AsksStamp(); after == before {
		t.Fatal("answer kept the stamp")
	}
}

func TestCheckAskStandard(t *testing.T) {
	opts := []AskOption{{Label: "A", Description: "keeps the timeline wide"}, {Label: "B", Description: "fits the phone"}}
	good := AskSpec{Title: "Ops layout", Summary: "Two layouts tried on live data.", Question: "Which one?", Options: opts, Recommend: 1}
	if err := CheckAskStandard(&good); err != nil || !good.Other {
		t.Fatalf("good choice: %v, other %v", err, good.Other)
	}
	free := AskSpec{Title: "Report", Summary: "The weekly rollup.", Question: "OK to send?"}
	if err := CheckAskStandard(&free); err != nil || free.Other {
		t.Fatalf("free text: %v, other %v", err, free.Other)
	}
	bad := map[string]AskSpec{
		"no summary":   {Title: "T", Question: "Q"},
		"long title":   {Title: strings.Repeat("x", AskTitleMax+1), Summary: "S", Question: "Q"},
		"no recommend": {Title: "T", Summary: "S", Question: "Q", Options: opts},
		"no rationale": {Title: "T", Summary: "S", Question: "Q", Recommend: 1, Options: []AskOption{{Label: "A"}, {Label: "B", Description: "d"}}},
	}
	for name, s := range bad {
		if err := CheckAskStandard(&s); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}
