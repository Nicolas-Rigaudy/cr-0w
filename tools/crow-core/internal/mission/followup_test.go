package mission

import (
	"errors"
	"strings"
	"testing"
)

// pendingOut is what `crow-pending inbox` prints: most overdue first.
const pendingOut = `[
 {"id": "followup:threads:aaa", "kind": "followup", "group": "waiting", "project": "lambda", "who": "Alex",
  "ask": "send the box list", "expected": "the list", "due": "2026-12-01", "overdue_days": 14, "since": "2026-11-20",
  "next": "order the boxes", "settle": true, "origin": {"source": "threads", "line": 59}, "answer": "edit or remove the source line"},
 {"id": "followup:paul:bbb", "kind": "followup", "group": "waiting", "project": "cr-0w", "who": "",
  "ask": "review   the\nproposal", "expected": null, "due": "2026-12-10", "overdue_days": 5, "since": "2026-12-02",
  "origin": {"source": "paul", "line": 4}, "answer": "edit or remove the source line"},
 {"id": "followup:threads:ccc", "kind": "followup", "group": "waiting", "project": "work", "who": "Annabelle",
  "ask": "reply to the mail", "expected": null, "due": null, "overdue_days": null, "since": "2026-12-08",
  "origin": {"source": "threads", "line": 61}, "answer": "edit or remove the source line"},
 {"id": "signal:run:1", "kind": "signal", "ask": "not a follow-up"}
]`

func withFollowups(env Env, out string, err error) Env {
	env.Followups = func() ([]byte, error) { return []byte(out), err }
	return env
}

func TestInboxListsFollowupsMostOverdueFirstAfterTheAsks(t *testing.T) {
	env, _, id := parked(t, false)
	env = withFollowups(env, pendingOut, nil)
	items, err := env.Inbox(false)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, it := range items {
		got = append(got, it.ID)
	}
	want := []string{id + "/v1/q1", "followup:threads:aaa", "followup:paul:bbb", "followup:threads:ccc"}
	if strings.Join(got, " ") != strings.Join(want, " ") {
		t.Fatalf("rows %v, want %v", got, want)
	}
	f := items[1]
	if f.Kind != "followup" || f.Type != "followup" || f.Source != "followup" || f.State != "open" ||
		len(f.Verbs) != 0 || f.Project != "lambda" || f.Ask != "Alex: send the box list" || f.Blocking {
		t.Fatalf("row %+v", f)
	}
	if f.Followup == nil || f.Followup.Who != "Alex" || *f.Followup.Due != "2026-12-01" ||
		*f.Followup.OverdueDays != 14 || f.Followup.Origin != "threads:59" || *f.Followup.Expected != "the list" {
		t.Fatalf("followup %+v", f.Followup)
	}
	if !strings.HasPrefix(f.Created, "2026-11-20T00:00:00") {
		t.Fatalf("created %q", f.Created)
	}
	if b := items[2]; b.Ask != "review the proposal" || b.Followup.OverdueDays == nil {
		t.Fatalf("row without who %+v", b)
	}
	if c := items[3]; c.Followup.Due != nil || c.Followup.OverdueDays != nil {
		t.Fatalf("undated row %+v", c.Followup)
	}
	all, err := env.Inbox(true)
	if err != nil || len(all) != len(items) {
		t.Fatalf("all: %d rows, %v", len(all), err)
	}
}

func TestFollowupSourceErrorsGiveNoRows(t *testing.T) {
	env, _ := newEnv(t)
	for name, e := range map[string]Env{
		"nil":     env,
		"error":   withFollowups(env, pendingOut, errors.New("crow-pending inbox: exit 1")),
		"garbage": withFollowups(env, "not json", nil),
		"empty":   withFollowups(env, "[]", nil),
	} {
		items, err := e.Inbox(false)
		if err != nil || len(items) != 0 {
			t.Fatalf("%s: %d rows, %v", name, len(items), err)
		}
	}
	if s := env.FollowupStamp(); s != "" {
		t.Fatalf("stamp without source %q", s)
	}
	a, b := withFollowups(env, pendingOut, nil).FollowupStamp(), withFollowups(env, "[]", nil).FollowupStamp()
	if a == "" || a == b {
		t.Fatalf("stamps %q %q", a, b)
	}
}

func TestFollowupIsSettledAtItsSource(t *testing.T) {
	env, _ := newEnv(t)
	env = withFollowups(env, pendingOut, nil)
	if _, err := env.InboxReply("followup:threads:aaa", Reply{Verb: "answer", Words: []string{"done"}, Surface: "cli"}); !errors.Is(err, ErrInvalid) ||
		!strings.Contains(err.Error(), "threads:59") {
		t.Fatalf("reply: %v", err)
	}
	if _, err := env.Hide("followup:threads:aaa", "cli"); !errors.Is(err, ErrInvalid) {
		t.Fatalf("hide: %v", err)
	}
	if _, err := env.Doc("followup:threads:aaa", ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("doc: %v", err)
	}
	d, err := env.InboxShow("followup:threads:aaa")
	if err != nil {
		t.Fatal(err)
	}
	want := "Waiting on Alex; expected: the list; due 2026-12-01, 14 days late; since 2026-11-20; then: order the boxes. Source threads:59; edit or remove the source line."
	if d.Summary != want || d.Path != "threads:59" {
		t.Fatalf("show %q %q", d.Summary, d.Path)
	}
}

func TestHideTicksTheSourceLineOfAFollowup(t *testing.T) {
	env, _ := newEnv(t)
	env = withFollowups(env, pendingOut, nil)
	var settled []string
	env.SettleFollowup = func(id string) error { settled = append(settled, id); return nil }
	it, err := env.Hide("followup:threads:aaa", "nest")
	if err != nil || it.State != "dropped" || strings.Join(settled, " ") != "followup:threads:aaa" {
		t.Fatalf("hide: %+v %v %v", it, settled, err)
	}
	if f := it.Followup; f.Text != "send the box list" || f.Next != "order the boxes" {
		t.Fatalf("followup %+v", f)
	}
	// A table row has no box to tick.
	if _, err := env.Hide("followup:paul:bbb", "nest"); !errors.Is(err, ErrInvalid) || !strings.Contains(err.Error(), "paul:4") {
		t.Fatalf("table row: %v", err)
	}
	env.SettleFollowup = func(string) error { return errors.New("threads:59 changed while it was settled") }
	if _, err := env.Hide("followup:threads:aaa", "nest"); !errors.Is(err, ErrConflict) || !strings.Contains(err.Error(), "changed") {
		t.Fatalf("refused: %v", err)
	}
}
