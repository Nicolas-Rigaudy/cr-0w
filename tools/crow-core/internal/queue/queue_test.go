package queue

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

var paris = time.FixedZone("CET", 3600)

func day(h, m int) time.Time { return time.Date(2026, 12, 16, h, m, 0, 0, paris) }

func store(t *testing.T) Store { return NewStore(filepath.Join(t.TempDir(), "local", "state")) }

type fakeDispatch struct {
	calls []string
	err   error
}

func (f *fakeDispatch) fn(st Entry, prompt, ctx string) (string, error) {
	f.calls = append(f.calls, st.ID+"|"+ctx+"|"+prompt)
	if f.err != nil {
		return "", f.err
	}
	return "run-" + st.ID, nil
}

func TestTonightStart(t *testing.T) {
	w := DefaultWindow // 23:00 to 07:00
	for _, c := range []struct {
		now, want time.Time
	}{
		{day(18, 0), day(23, 0)},   // evening: the window start
		{day(23, 30), day(23, 30)}, // window open: now
		{day(2, 0), day(2, 0)},     // after midnight, still open: now
		{day(8, 0), day(23, 0)},    // morning: tonight's start
	} {
		if got := TonightStart(c.now, w); !got.Equal(c.want) {
			t.Errorf("TonightStart(%s) = %s, want %s", c.now.Format("15:04"), got.Format(time.RFC3339), c.want.Format(time.RFC3339))
		}
	}
	day := Window{Start: "13:00", End: "17:00"} // a window inside one day
	if got := TonightStart(day0(18), day); !got.Equal(day0(13).AddDate(0, 0, 1)) {
		t.Errorf("after a same-day window: %s", got)
	}
}

func day0(h int) time.Time { return day(h, 0) }

// AC1: a start for tonight shows its expected start, then queues at the window start.
func TestTonightQueuesAtWindowStart(t *testing.T) {
	s := store(t)
	if err := os.MkdirAll(filepath.Dir(s.Settings), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(s.Settings, []byte(`{"afk":{"start":"22:30"}}`), 0o644); err != nil {
		t.Fatal(err)
	}
	st, err := s.Add(New{Project: "cr-0w", Ref: "item_454", When: Tonight}, day(18, 0))
	if err != nil {
		t.Fatal(err)
	}
	if st.NotBefore != day(22, 30).Format(time.RFC3339) {
		t.Fatalf("expected start %s, want 22:30", st.NotBefore)
	}
	ls, _ := s.List()
	if len(ls) != 1 || ls[0].NotBefore != st.NotBefore || ls[0].Title != "item_454" {
		t.Fatalf("list before the window: %+v", ls)
	}
	f := &fakeDispatch{}
	rep, err := Tick(s, day(22, 29), "/h", f.fn)
	if err != nil || len(rep.Queued) != 0 || len(f.calls) != 0 {
		t.Fatalf("queued before the window: %+v %v %v", rep, f.calls, err)
	}
	rep, err = Tick(s, day(22, 31), "/h", f.fn)
	if err != nil || len(rep.Queued) != 1 {
		t.Fatalf("not queued at the window: %+v %v", rep, err)
	}
	if !strings.Contains(f.calls[0], "|afk|") || !strings.Contains(f.calls[0], "item_454") || !strings.Contains(f.calls[0], "/h/local/owner-prefs.md") {
		t.Fatalf("dispatch call %q", f.calls[0])
	}
	if ls, _ := s.List(); len(ls) != 0 {
		t.Fatalf("tonight start still listed: %+v", ls)
	}
	if b, _ := os.ReadFile(s.Log); !strings.Contains(string(b), "run-"+st.ID) {
		t.Fatalf("queued log: %s", b)
	}
	Tick(s, day(23, 0), "/h", f.fn)
	if len(f.calls) != 1 {
		t.Fatalf("tonight start queued twice: %v", f.calls)
	}
}

// AC2: a daily start queues once per day at its time, and cancel removes it.
func TestDailyOncePerDayAndCancel(t *testing.T) {
	s := store(t)
	st, err := s.Add(New{Project: "cr-0w", Prompt: "Run the weekly checks\nand report", When: Daily, At: "09:00"}, day(10, 0))
	if err != nil {
		t.Fatal(err)
	}
	if st.Title != "Run the weekly checks" {
		t.Errorf("title %q", st.Title)
	}
	tomorrow9 := day(9, 0).AddDate(0, 0, 1)
	if st.NotBefore != tomorrow9.Format(time.RFC3339) {
		t.Fatalf("expected start %s, want tomorrow 09:00", st.NotBefore)
	}
	f := &fakeDispatch{}
	for _, now := range []time.Time{day(11, 0), tomorrow9.Add(time.Minute), tomorrow9.Add(2 * time.Minute), tomorrow9.Add(5 * time.Hour)} {
		if _, err := Tick(s, now, "/h", f.fn); err != nil {
			t.Fatal(err)
		}
	}
	if len(f.calls) != 1 || !strings.Contains(f.calls[0], "|day|Run the weekly checks\nand report") {
		t.Fatalf("calls %q, want one on day 2", f.calls)
	}
	ls, _ := s.List()
	if len(ls) != 1 || ls[0].NotBefore != tomorrow9.AddDate(0, 0, 1).Format(time.RFC3339) || ls[0].LastRun != "run-"+st.ID {
		t.Fatalf("after the start: %+v", ls)
	}
	// Core down three days: one start, then the next day.
	late := tomorrow9.AddDate(0, 0, 4).Add(time.Hour)
	Tick(s, late, "/h", f.fn)
	Tick(s, late.Add(time.Minute), "/h", f.fn)
	if len(f.calls) != 2 {
		t.Fatalf("missed days queued %d times, want once", len(f.calls)-1)
	}
	if _, err := s.Cancel(st.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Cancel(st.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second cancel: %v", err)
	}
	Tick(s, late.AddDate(0, 0, 2), "/h", f.fn)
	if len(f.calls) != 2 {
		t.Fatal("cancelled start queued")
	}
}

func TestRefusedDispatchRetries(t *testing.T) {
	s := store(t)
	s.Add(New{Project: "cr-0w", Ref: "item_1", When: Tonight}, day(18, 0))
	f := &fakeDispatch{err: errors.New("no account")}
	rep, _ := Tick(s, day(23, 1), "/h", f.fn)
	ls, _ := s.List()
	if len(rep.Failed) != 1 || len(ls) != 1 || ls[0].LastError != "no account" {
		t.Fatalf("refused: %+v %+v", rep, ls)
	}
	f.err = nil
	Tick(s, day(23, 3), "/h", f.fn)
	if ls, _ := s.List(); len(ls) != 0 || len(f.calls) != 2 {
		t.Fatalf("retry: %+v %v", ls, f.calls)
	}
}

func TestAddRefuses(t *testing.T) {
	s := store(t)
	for _, n := range []New{
		{Ref: "item_1", When: Tonight},
		{Project: "p", When: Tonight},
		{Project: "p", Ref: "item_1", Prompt: "x", When: Tonight},
		{Project: "p", Ref: "rm -rf", When: Tonight},
		{Project: "p", Ref: "item_1", When: "weekly"},
		{Project: "p", Ref: "item_1", When: Next, By: "agent"},
		{Project: "p", Ref: "item_1", When: Daily, At: "25:00"},
		{Project: "p", Ref: "item_1", When: Tonight, At: "09:00"},
	} {
		if _, err := s.Add(n, day(10, 0)); err == nil {
			t.Errorf("Add(%+v) accepted", n)
		}
	}
}

// item_525 AC3: a manual entry starts before the auto ones queued earlier, and now goes first.
func TestManualStartsBeforeAuto(t *testing.T) {
	s := store(t)
	for _, n := range []New{
		{Project: "p", Ref: "item_1", When: Next, By: Auto},
		{Project: "p", Ref: "item_2", When: Next},
		{Project: "p", Ref: "item_3", When: Tonight},
		{Project: "p", Ref: "item_4", When: Now},
	} {
		if _, err := s.Add(n, day(10, 0)); err != nil {
			t.Fatal(err)
		}
	}
	var got []string
	run := func(e Entry, _, _ string) (string, error) { got = append(got, e.Ref); return "r", nil }
	if _, err := Tick(s, day(10, 1), "/h", run); err != nil {
		t.Fatal(err)
	}
	if strings.Join(got, " ") != "item_4 item_2 item_1" {
		t.Fatalf("started %v; item_3 waits for tonight", got)
	}
}

// A dispatch that queues a launch takes the lock itself, and an entry cancelled meanwhile
// stays gone.
func TestTickLeavesTheQueueOpenDuringADispatch(t *testing.T) {
	s := store(t)
	st, _ := s.Add(New{Project: "p", Prompt: "x", When: Daily, At: "09:00"}, day(8, 0))
	done := make(chan error, 1)
	go func() {
		_, err := Tick(s, day(9, 1), "/h", func(Entry, string, string) (string, error) {
			if _, err := s.Add(New{Project: "p", Ref: "item_2", When: Next}, day(9, 1)); err != nil {
				return "", err
			}
			_, err := s.Cancel(st.ID)
			return "r", err
		})
		done <- err
	}()
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the tick holds the queue lock during a dispatch")
	}
	if ls, _ := s.List(); len(ls) != 1 || ls[0].Ref != "item_2" {
		t.Fatalf("queue %+v", ls)
	}
}

// Go and bin/crow-queue share the file: each reads the other's entries, and a Go write keeps
// every field of a launch entry.
func TestSharedWithPython(t *testing.T) {
	home := t.TempDir()
	s := NewStore(filepath.Join(home, "local", "state"))
	bin, _ := filepath.Abs("../../../../bin")
	py := func(name string, args ...string) string {
		c := exec.Command(filepath.Join(bin, name), args...)
		c.Env = append(os.Environ(), "CROW_HOME="+home)
		out, err := c.CombinedOutput()
		if err != nil {
			t.Fatalf("%s %v: %v %s", name, args, err, out)
		}
		return strings.TrimSpace(string(out))
	}
	id := py("crow-children", "enqueue", "--kind", "run", "--project", "demo", "--account", "main", "--why", "full", "--", "true")
	before := py("crow-children", "queue", "--json")
	st, err := s.Add(New{Project: "demo", Ref: "item_1", When: Now}, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	var x, y any
	after := py("crow-children", "queue", "--json")
	if json.Unmarshal([]byte(before), &x) != nil || json.Unmarshal([]byte(after), &y) != nil || !reflect.DeepEqual(x, y) {
		t.Errorf("a Go write changed the launch:\n%s\n%s", before, after)
	}
	if out := py("crow-queue", "list"); !strings.HasPrefix(out, st.ID) || !strings.Contains(out, id) {
		t.Errorf("list:\n%s", out)
	}
	py("crow-queue", "drop", st.ID)
	if ls, err := s.List(); err != nil || len(ls) != 1 || ls[0].ID != id || ls[0].Argv[0] != "true" {
		t.Errorf("list %+v %v", ls, err)
	}
}

// item_555: a start refused for good stays as a failed row, on disk, until Retry; the others go on.
func TestFinalRefusalWaitsForRetry(t *testing.T) {
	s := store(t)
	bad, _ := s.Add(New{Project: "a", Ref: "item_1", When: Next}, day(9, 0))
	s.Add(New{Project: "b", Ref: "item_2", When: Next}, day(9, 0))
	var calls []string
	refuse := true
	d := func(st Entry, _, _ string) (string, error) {
		calls = append(calls, st.Project)
		if st.Project == "a" && refuse {
			return "", fmt.Errorf("%w: work on a branch", ErrFinal)
		}
		return "run", nil
	}
	Tick(s, day(9, 1), "/h", d)
	Tick(NewStore(filepath.Dir(filepath.Dir(s.Path))), day(9, 2), "/h", d) // a restarted core reads the same file
	ls, _ := s.List()
	if !reflect.DeepEqual(calls, []string{"a", "b"}) || len(ls) != 1 || ls[0].Failed == "" || !strings.Contains(ls[0].LastError, "work on a branch") {
		t.Fatalf("%v %+v", calls, ls)
	}
	refuse = false
	if _, err := s.Retry(bad.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Retry(bad.ID); !errors.Is(err, ErrNotFailed) {
		t.Fatalf("second retry: %v", err)
	}
	Tick(s, day(9, 3), "/h", d)
	if ls, _ := s.List(); len(ls) != 0 || len(calls) != 3 {
		t.Fatalf("after retry %v %+v", calls, ls)
	}
}

func TestDailyFinalRefusalTriesItsNextDay(t *testing.T) {
	s := store(t)
	s.Add(New{Project: "a", Ref: "item_1", When: Daily, At: "10:00"}, day(9, 0))
	f := &fakeDispatch{err: ErrFinal}
	Tick(s, day(10, 1), "/h", f.fn)
	Tick(s, day(10, 2), "/h", f.fn)
	if ls, _ := s.List(); len(f.calls) != 1 || len(ls) != 1 || ls[0].Failed == "" {
		t.Fatalf("%v %+v", f.calls, ls)
	}
	f.err = nil
	Tick(s, day(10, 1).AddDate(0, 0, 1), "/h", f.fn)
	if ls, _ := s.List(); len(f.calls) != 2 || len(ls) != 1 || ls[0].Failed != "" {
		t.Fatalf("next day %v %+v", f.calls, ls)
	}
}

// A dismissed daily start is still in the queue, for its next day; any other one leaves it.
func TestDismissKeepsADailyStart(t *testing.T) {
	s := store(t)
	daily, _ := s.Add(New{Project: "a", Ref: "item_1", When: Daily, At: "10:00"}, day(9, 0))
	once, _ := s.Add(New{Project: "b", Ref: "item_2", When: Next}, day(9, 0))
	if _, err := s.Dismiss(daily.ID); !errors.Is(err, ErrNotFailed) {
		t.Errorf("dismiss before a failure: %v", err)
	}
	f := &fakeDispatch{err: ErrFinal}
	Tick(s, day(10, 1), "/h", f.fn)
	for _, id := range []string{daily.ID, once.ID} {
		if _, err := s.Dismiss(id); err != nil {
			t.Fatal(err)
		}
	}
	ls, _ := s.List()
	if len(ls) != 1 || ls[0].ID != daily.ID || ls[0].Failed != "" || ls[0].LastError != "" || ls[0].NotBefore != day(10, 0).AddDate(0, 0, 1).Format(time.RFC3339) {
		t.Fatalf("after dismiss %+v", ls)
	}
	f.err = nil
	Tick(s, day(10, 2), "/h", f.fn)
	if len(f.calls) != 2 {
		t.Errorf("started again the same day: %v", f.calls)
	}
	Tick(s, day(10, 1).AddDate(0, 0, 1), "/h", f.fn)
	if len(f.calls) != 3 {
		t.Errorf("next day: %v", f.calls)
	}
	if _, err := s.Dismiss(once.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("dismiss a gone entry: %v", err)
	}
}
