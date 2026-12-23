package progress

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type fake struct {
	Watch
	now     time.Time
	posted  []string
	dropped []string
	notices int
	fail    error
}

func newFake(t *testing.T, now time.Time) *fake {
	f := &fake{now: now}
	f.Watch = Watch{StateDir: t.TempDir(), Now: func() time.Time { return f.now },
		Post: func(title, summary, _, _, _ string) (string, error) {
			if f.fail != nil {
				return "", f.fail
			}
			if len([]rune(title)) > 80 {
				t.Errorf("title too long: %q", title)
			}
			f.posted = append(f.posted, summary)
			return fmt.Sprintf("ask-%d", len(f.posted)), nil
		},
		Drop:   func(id string) error { f.dropped = append(f.dropped, id); return nil },
		Notice: func(string, string) { f.notices++ }}
	return f
}

func (f *fake) pass(t *testing.T, agents ...any) []Finding {
	t.Helper()
	out, err := f.Pass(map[string]any{"agents": agents})
	if err != nil {
		t.Fatal(err)
	}
	return out
}

type change struct {
	TS      time.Time `json:"ts"`
	Session string    `json:"session"`
	State   string    `json:"state"`
	Ask     bool      `json:"ask"`
}

// Three unattended drivers stopped on a permission prompt on 2026-12-22 and 23, the longest for
// 8.6 hours. This replays the states core recorded, a tick every two minutes: each hold reaches the
// Inbox within 30 minutes and its ask closes when the session moves.
func TestRecordedHeldDriversReachTheInbox(t *testing.T) {
	fh, err := os.Open("testdata/held-sessions.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	defer fh.Close()
	bySession := map[string][]change{}
	for sc := bufio.NewScanner(fh); sc.Scan(); {
		var c change
		if err := json.Unmarshal(sc.Bytes(), &c); err != nil {
			t.Fatal(err)
		}
		bySession[c.Session] = append(bySession[c.Session], c)
	}
	long := 0
	for who, cs := range bySession {
		var holds [][2]time.Time
		for i, c := range cs {
			if c.State == "waiting" && c.Ask && i+1 < len(cs) && cs[i+1].TS.Sub(c.TS) > 30*time.Minute {
				holds = append(holds, [2]time.Time{c.TS, cs[i+1].TS})
			}
		}
		long += len(holds)
		f := newFake(t, cs[0].TS)
		var raised []time.Time
		at := 0
		for ; f.now.Before(cs[len(cs)-1].TS.Add(4 * time.Minute)); f.now = f.now.Add(2 * time.Minute) {
			for at+1 < len(cs) && !cs[at+1].TS.After(f.now) {
				at++
			}
			c := cs[at]
			row := map[string]any{"kind": "session", "session_id": who, "pid": "42", "account": "main", "project": "app",
				"title": "You are the driver", "state": c.State, "attached": false, "last_activity_s": f.now.Sub(c.TS).Seconds()}
			if c.State == "waiting" {
				row["state_reason"] = "idle_prompt"
				if c.Ask {
					row["state_reason"] = "permission_prompt"
				}
			}
			for range f.pass(t, row) {
				raised = append(raised, f.now)
			}
		}
		if len(raised) != len(holds) || len(f.dropped) != len(holds) || f.notices != len(holds) {
			t.Errorf("%s: %d holds, raised %v, closed %v, %d notices", who, len(holds), raised, f.dropped, f.notices)
			continue
		}
		for i, h := range holds {
			if d := raised[i].Sub(h[0]); d < 0 || d > 30*time.Minute {
				t.Errorf("%s: hold from %s raised after %s", who, h[0], d)
			}
		}
	}
	if long < 3 {
		t.Errorf("the recording holds %d long waits, want at least 3", long)
	}
}

func TestWhatCountsAsHeld(t *testing.T) {
	for _, c := range []struct {
		kind, state, reason string
		want                bool
	}{
		{"session", "waiting", "permission_prompt", true},
		{"session", "waiting", "", true}, // a question
		{"session", "setup", "", true},
		{"session", "failed", "api_error", true},
		{"session", "waiting", "idle_prompt", false},
		{"session", "idle", "idle_prompt", false},
		{"session", "working", "", false},
		{"run", "waiting", "", false},
	} {
		f := newFake(t, time.Now())
		f.pass(t, map[string]any{"kind": c.kind, "state": c.state, "state_reason": c.reason, "session_id": "s", "last_activity_s": 700.0})
		if (len(f.posted) == 1) != c.want {
			t.Errorf("%+v: posted %q", c, f.posted)
		}
	}
}

// The owner reading or answering in a session gets no ask about it. A session left attached does.
func TestTheHeldAskWaitsWhileTheOwnerUsesTheSession(t *testing.T) {
	row := func(input any) map[string]any {
		return map[string]any{"kind": "session", "state": "waiting", "state_reason": "permission_prompt", "session_id": "s",
			"attached": true, "last_activity_s": 1200.0, "owner_input_s": input}
	}
	f := newFake(t, time.Now())
	if f.pass(t, row(30.0)); len(f.posted) != 0 || f.notices != 0 {
		t.Fatalf("asked while the owner types: %q", f.posted)
	}
	if f.pass(t, row(700.0)); len(f.posted) != 1 {
		t.Fatalf("the owner left: posted %q", f.posted)
	}
	if f.pass(t, row(5.0)); len(f.dropped) != 0 { // back at the prompt: the ask stays until the session moves
		t.Errorf("dropped %q", f.dropped)
	}
	night := newFake(t, time.Now())
	if night.pass(t, row(nil)); len(night.posted) != 1 {
		t.Errorf("attached, no input known: posted %q", night.posted)
	}
}

func TestAFailedAskIsTriedAgain(t *testing.T) {
	f := newFake(t, time.Now())
	row := map[string]any{"kind": "session", "state": "waiting", "session_id": "s", "last_activity_s": 700.0}
	f.fail = errors.New("no notes folder")
	if _, err := f.Pass(map[string]any{"agents": []any{row}}); err == nil {
		t.Error("the failed ask is not reported")
	}
	f.fail = nil
	if f.pass(t, row); len(f.posted) != 1 {
		t.Errorf("posted %q", f.posted)
	}
}

func TestACorruptStateIsSetAsideAndTheWatchGoesOn(t *testing.T) {
	f := newFake(t, time.Date(2026, 12, 23, 2, 0, 0, 0, time.UTC))
	if err := os.WriteFile(filepath.Join(f.StateDir, StateFile), []byte(`{"held":{"x":"ask-0"},"told`), 0o600); err != nil {
		t.Fatal(err)
	}
	row := map[string]any{"kind": "session", "state": "waiting", "session_id": "s", "last_activity_s": 700.0}
	_, err := f.Pass(map[string]any{"agents": []any{row}})
	if err == nil || !strings.Contains(err.Error(), "set aside") || len(f.posted) != 1 || len(f.dropped) != 0 {
		t.Errorf("err %v, posted %q, dropped %q", err, f.posted, f.dropped)
	}
	if b, err := os.ReadFile(filepath.Join(f.StateDir, StateFile+".bad-20261223T020000")); err != nil || !strings.Contains(string(b), "ask-0") {
		t.Errorf("the bad file: %s (%v)", b, err)
	}
	if f.pass(t, row); len(f.posted) != 1 {
		t.Errorf("asked again: %q", f.posted)
	}
}

func TestNothingIsRaisedWhenTheStateCannotBeSaved(t *testing.T) {
	f := newFake(t, time.Now())
	if err := os.Mkdir(filepath.Join(f.StateDir, StateFile+".tmp"), 0o700); err != nil {
		t.Fatal(err)
	}
	row := map[string]any{"kind": "session", "state": "waiting", "session_id": "s", "last_activity_s": 700.0}
	if _, err := f.Pass(map[string]any{"agents": []any{row}}); err == nil || len(f.posted) != 0 {
		t.Errorf("err %v, posted %q", err, f.posted)
	}
}

// AC2: a run that stops writing is flagged within 30 minutes, once, and again after it moved.
func TestAStalledRunIsFlaggedWithin30Minutes(t *testing.T) {
	start := time.Date(2026, 12, 22, 20, 0, 0, 0, time.UTC)
	f := newFake(t, start)
	last := start
	var at []time.Duration
	for ; f.now.Before(start.Add(3 * time.Hour)); f.now = f.now.Add(2 * time.Minute) {
		if f.now.Equal(start.Add(2 * time.Hour)) {
			last = f.now
		}
		row := map[string]any{"kind": "run", "run_id": "run-12345678", "label": "x", "project": "app", "state": "quiet",
			"last_activity_s": f.now.Sub(last).Seconds()}
		for range f.pass(t, row) {
			at = append(at, f.now.Sub(last))
		}
	}
	if len(at) != 2 || at[0] > 30*time.Minute || at[1] > 30*time.Minute {
		t.Errorf("flagged after %v, want twice within 30 minutes", at)
	}
	b, err := os.ReadFile(filepath.Join(f.StateDir, FindingsFile))
	if err != nil || strings.Count(string(b), `"key":"stalled:run-12345678"`) != 2 {
		t.Errorf("findings %s (%v)", b, err)
	}
	// cdx's own stall field flags an interactive session too.
	if got := f.pass(t, map[string]any{"kind": "session", "session_id": "s", "state": "working", "stalled": true}); len(got) != 1 {
		t.Errorf("stalled session: %+v", got)
	}
}

func TestABuildWithoutCommitsIsFlaggedOncePerCommit(t *testing.T) {
	start := time.Date(2026, 12, 22, 20, 0, 0, 0, time.UTC)
	f := newFake(t, start)
	row := map[string]any{"kind": "run", "run_kind": "build", "run_id": "r1", "state": "working", "started_at": start.Format(time.RFC3339)}
	got := 0
	step := func(d time.Duration) {
		for end := f.now.Add(d); f.now.Before(end); f.now = f.now.Add(10 * time.Minute) {
			got += len(f.pass(t, row))
		}
	}
	if step(80 * time.Minute); got != 0 {
		t.Fatalf("flagged %d times before the limit", got)
	}
	if step(time.Hour); got != 1 {
		t.Fatalf("flagged %d times, want 1", got)
	}
	row["commits"] = []any{"abc1234 new[PY]: first"}
	if step(80 * time.Minute); got != 1 {
		t.Fatalf("a new commit restarts the count: %d", got)
	}
	if step(time.Hour); got != 2 {
		t.Fatalf("flagged %d times, want 2", got)
	}
}

func TestReceiptsAndNotices(t *testing.T) {
	now := time.Date(2026, 12, 22, 20, 30, 0, 0, time.UTC)
	f := newFake(t, now)
	write := func(name, text string) {
		if err := os.WriteFile(filepath.Join(f.StateDir, name), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write("receipts.jsonl", `{"job":"run:app/a","run_id":"with"}`+"\n")
	var ev strings.Builder
	for i := range 4 {
		fmt.Fprintf(&ev, `{"key":"k%d","child":"busy","project":"app","at":%q}`+"\n", i, now.Add(-time.Duration(i)*10*time.Minute).Format(time.RFC3339))
		fmt.Fprintf(&ev, `{"key":"i%d","child":"done-turns","state":"idle","project":"app","at":%q}`+"\n", i, now.Add(-time.Duration(i)*10*time.Minute).Format(time.RFC3339))
		fmt.Fprintf(&ev, `{"key":"q%d","child":"calm","project":"app","at":%q}`+"\n", i, now.Add(-time.Duration(i)*25*time.Minute).Format(time.RFC3339))
	}
	write("child-events.jsonl", ev.String())
	ended := func(id string, ago time.Duration) any {
		return map[string]any{"run_id": id, "label": "l", "account": "main", "project": "app", "status": "failed", "ended_at": now.Add(-ago).Format(time.RFC3339)}
	}
	inMission := func(id string, core bool) any { // core: the tick's own run; else a linked run, which has a watcher
		r := ended(id, time.Hour).(map[string]any)
		r["mission"], r["core_settled"] = "m1", core
		return r
	}
	rows := map[string]any{"finished": []any{ended("with", time.Hour), ended("without", time.Hour), ended("fresh", time.Minute), ended("old", 30*time.Hour),
		inMission("core", true), inMission("linked", false)}}
	got, err := f.Pass(rows)
	if err != nil || len(got) != 3 || got[0].Key != "no-receipt:without" || got[1].Key != "no-receipt:linked" || !strings.HasPrefix(got[2].Key, "notices:busy:") {
		t.Errorf("got %+v (%v)", got, err)
	}
	if again, _ := f.Pass(rows); len(again) != 0 {
		t.Errorf("told twice: %+v", again)
	}
}
