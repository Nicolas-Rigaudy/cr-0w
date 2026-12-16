// Package schedule holds starts set for later (item_454): tonight, at the start of the AFK
// window, or every day at a set time. It starts nothing itself: the core tick hands each
// due start to crow-runs dispatch, which picks the account and joins the launch queue.
package schedule

import (
	"cmp"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
)

// When values.
const (
	Tonight = "tonight"
	Daily   = "daily"
)

// Window is the AFK window, local clock times ("23:00" to "07:00").
type Window struct {
	Start string `json:"start"`
	End   string `json:"end"`
}

// DefaultWindow is the AFK window when local/schedule.json names none.
var DefaultWindow = Window{Start: "23:00", End: "07:00"}

// Start is one scheduled start. Ref is a Logics item to build, or Prompt the text of the run.
type Start struct {
	ID         string `json:"id"`
	Project    string `json:"project"`
	Ref        string `json:"ref,omitempty"`
	Prompt     string `json:"prompt,omitempty"`
	Title      string `json:"title"`
	When       string `json:"when"`              // tonight or daily
	At         string `json:"at,omitempty"`      // daily: local HH:MM
	Account    string `json:"account,omitempty"` // empty: the account policy picks
	Next       string `json:"next"`              // expected start, RFC 3339
	Created    string `json:"created"`
	LastQueued string `json:"last_queued,omitempty"` // daily: last time the tick handed it over
	LastRun    string `json:"last_run,omitempty"`    // run id or launch queue id of that start
	LastError  string `json:"last_error,omitempty"`  // dispatch refused: retried next tick
}

// Store keeps the AFK window (local/schedule.json, owner config), the pending starts and
// the log of starts handed over (machine state under local/state/schedule/).
type Store struct {
	Settings string
	Starts   string
	Log      string
}

// NewStore places the files under a CROW_HOME.
func NewStore(home string) Store {
	dir := filepath.Join(home, "local", "state", "schedule")
	return Store{
		Settings: filepath.Join(home, "local", "schedule.json"),
		Starts:   filepath.Join(dir, "starts.json"),
		Log:      filepath.Join(dir, "queued.jsonl"),
	}
}

var mu sync.Mutex

var clockRE = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)

// Window reads the AFK window, DefaultWindow when the file or a field is missing.
func (s Store) Window() (Window, error) {
	w := DefaultWindow
	b, err := os.ReadFile(s.Settings)
	if errors.Is(err, os.ErrNotExist) {
		return w, nil
	}
	if err != nil {
		return w, err
	}
	var f struct {
		AFK Window `json:"afk"`
	}
	if err := json.Unmarshal(b, &f); err != nil {
		return w, fmt.Errorf("%s: %w", s.Settings, err)
	}
	if f.AFK.Start != "" {
		w.Start = f.AFK.Start
	}
	if f.AFK.End != "" {
		w.End = f.AFK.End
	}
	if !clockRE.MatchString(w.Start) || !clockRE.MatchString(w.End) {
		return DefaultWindow, fmt.Errorf("%s: afk start and end must be HH:MM", s.Settings)
	}
	return w, nil
}

// at is day's date at clock hh:mm in day's location.
func at(day time.Time, clock string) time.Time {
	t, _ := time.Parse("15:04", clock)
	return time.Date(day.Year(), day.Month(), day.Day(), t.Hour(), t.Minute(), 0, 0, day.Location())
}

// TonightStart is when a start set for tonight at now begins: now while the AFK window is
// open, else the next window start.
func TonightStart(now time.Time, w Window) time.Time {
	start, end := at(now, w.Start), at(now, w.End)
	if !end.After(start) { // the window crosses midnight
		if now.Before(end) || !now.Before(start) {
			return now
		}
		return start
	}
	if !now.Before(start) && now.Before(end) {
		return now
	}
	if now.Before(start) {
		return start
	}
	return start.AddDate(0, 0, 1)
}

// NextDaily is the first time clock comes after now.
func NextDaily(now time.Time, clock string) time.Time {
	t := at(now, clock)
	if !t.After(now) {
		t = at(now.AddDate(0, 0, 1), clock)
	}
	return t
}

// New is what a caller asks to schedule.
type New struct {
	Project string `json:"project"`
	Ref     string `json:"ref,omitempty"`
	Prompt  string `json:"prompt,omitempty"`
	Title   string `json:"title,omitempty"`
	When    string `json:"when"`
	At      string `json:"at,omitempty"`
	Account string `json:"account,omitempty"`
}

var refRE = regexp.MustCompile(`^[a-z]+_\d+$`)

// Add validates n, sets its expected start and saves it.
func (s Store) Add(n New, now time.Time) (Start, error) {
	n.Project, n.Ref, n.Prompt = strings.TrimSpace(n.Project), strings.TrimSpace(n.Ref), strings.TrimSpace(n.Prompt)
	switch {
	case n.Project == "":
		return Start{}, errors.New("project: required")
	case (n.Ref == "") == (n.Prompt == ""):
		return Start{}, errors.New("give one of ref or prompt")
	case n.Ref != "" && !refRE.MatchString(n.Ref):
		return Start{}, fmt.Errorf("ref %q is not a Logics id (item_123)", n.Ref)
	}
	st := Start{Project: n.Project, Ref: n.Ref, Prompt: n.Prompt, Title: strings.TrimSpace(n.Title), When: n.When, Account: n.Account,
		Created: now.Format(time.RFC3339)}
	switch n.When {
	case Tonight:
		if n.At != "" {
			return Start{}, errors.New("at only applies to daily")
		}
		w, err := s.Window()
		if err != nil {
			return Start{}, err
		}
		st.Next = TonightStart(now, w).Format(time.RFC3339)
	case Daily:
		if !clockRE.MatchString(n.At) {
			return Start{}, errors.New("daily needs at as HH:MM")
		}
		st.At = n.At
		st.Next = NextDaily(now, n.At).Format(time.RFC3339)
	default:
		return Start{}, errors.New("when must be tonight or daily")
	}
	if st.Title == "" {
		st.Title = cmp.Or(st.Ref, firstLine(st.Prompt))
	}
	id, err := newID()
	if err != nil {
		return Start{}, err
	}
	st.ID = id
	mu.Lock()
	defer mu.Unlock()
	all, err := s.read()
	if err != nil {
		return Start{}, err
	}
	return st, s.write(append(all, st))
}

// List returns the pending starts, soonest first.
func (s Store) List() ([]Start, error) {
	mu.Lock()
	defer mu.Unlock()
	all, err := s.read()
	slices.SortStableFunc(all, func(a, b Start) int { return strings.Compare(a.Next, b.Next) })
	return all, err
}

// ErrNotFound is returned by Cancel for an unknown id.
var ErrNotFound = errors.New("no scheduled start with that id")

// Cancel removes a pending start.
func (s Store) Cancel(id string) (Start, error) {
	mu.Lock()
	defer mu.Unlock()
	all, err := s.read()
	if err != nil {
		return Start{}, err
	}
	i := slices.IndexFunc(all, func(st Start) bool { return st.ID == id })
	if i < 0 {
		return Start{}, ErrNotFound
	}
	gone := all[i]
	return gone, s.write(slices.Delete(all, i, i+1))
}

func (s Store) read() ([]Start, error) {
	b, err := os.ReadFile(s.Starts)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var f struct {
		Starts []Start `json:"starts"`
	}
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, fmt.Errorf("%s: %w", s.Starts, err)
	}
	return f.Starts, nil
}

func (s Store) write(all []Start) error {
	if all == nil {
		all = []Start{}
	}
	b, err := json.MarshalIndent(struct {
		Starts []Start `json:"starts"`
	}{all}, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(s.Starts), 0o755); err != nil {
		return err
	}
	tmp := s.Starts + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.Starts)
}

func (s Store) logQueued(st Start, ts time.Time) error {
	if err := os.MkdirAll(filepath.Dir(s.Log), 0o755); err != nil {
		return err
	}
	f, err := os.OpenFile(s.Log, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	b, _ := json.Marshal(struct {
		TS string `json:"ts"`
		Start
	}{ts.UTC().Format(time.RFC3339), st})
	_, err = f.Write(append(b, '\n'))
	return err
}

// Dispatch hands one start to crow-runs dispatch. ctx is afk for tonight starts.
type Dispatch func(st Start, prompt, ctx string) (runOrQueueID string, err error)

// Report is what one tick did.
type Report struct {
	Queued []Start  `json:"queued"`
	Failed []string `json:"failed,omitempty"`
}

// Tick hands every start whose expected start has come to dispatch. A tonight start then
// leaves the list; a daily start moves to its next day, once even after missed days.
// A refused dispatch keeps the start and is retried on the next tick.
func Tick(s Store, now time.Time, home string, d Dispatch) (Report, error) {
	var rep Report
	mu.Lock()
	defer mu.Unlock()
	all, err := s.read()
	if err != nil || len(all) == 0 {
		return rep, err
	}
	keep := all[:0]
	changed := false
	for _, st := range all {
		next, err := time.Parse(time.RFC3339, st.Next)
		if err != nil || next.After(now) {
			keep = append(keep, st)
			continue
		}
		changed = true
		ctx := "day"
		if st.When == Tonight {
			ctx = "afk"
		}
		id, err := d(st, PromptOf(home, st), ctx)
		if err != nil {
			st.LastError = err.Error()
			rep.Failed = append(rep.Failed, st.ID+": "+err.Error())
			keep = append(keep, st)
			continue
		}
		st.LastError, st.LastRun, st.LastQueued = "", id, now.Format(time.RFC3339)
		if lerr := s.logQueued(st, now); lerr != nil {
			rep.Failed = append(rep.Failed, st.ID+": log: "+lerr.Error())
		}
		rep.Queued = append(rep.Queued, st)
		if st.When == Daily {
			st.Next = NextDaily(now.In(next.Location()), st.At).Format(time.RFC3339)
			keep = append(keep, st)
		}
	}
	if !changed {
		return rep, nil
	}
	return rep, s.write(keep)
}

// PromptOf is the run prompt of a start: its own text, or the build prompt of its item.
func PromptOf(home string, st Start) string {
	if st.Prompt != "" {
		return st.Prompt
	}
	return fmt.Sprintf(`Build the Logics backlog item %s of project %s (a scheduled start).
Read %s/local/owner-prefs.md and the repo CLAUDE.md first, then the item.
Build what its acceptance criteria ask, on a branch, and run the repo's tests.
Never push, merge, mail or post. Note any part you skip in the item's Notes and in your report.
Report what landed with commit ids and what was skipped and why.
`, st.Ref, st.Project, home)
}

func newID() (string, error) {
	b := make([]byte, 4)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return "sched-" + hex.EncodeToString(b), nil
}

func firstLine(s string) string {
	s, _, _ = strings.Cut(s, "\n")
	if r := []rune(s); len(r) > 60 {
		s = string(r[:60]) + "…"
	}
	return s
}
