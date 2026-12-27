// Package queue is the one list of work waiting to start (item_525): <state>/queue/queue.json,
// shared with bin/crow_queue.py, which documents the entry fields and the order. Both sides
// hold a flock on queue.lock around each read-change-write.
//
// Tick hands the due starts to crow-runs dispatch, which picks the account. A start refused
// for want of room comes back as a launch entry, which crow-children drain re-runs. AFK jobs
// are only listed: the AFK orchestrator starts them.
package queue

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
	"syscall"
	"time"
)

// When values.
const (
	Now     = "now"
	Next    = "next"
	Tonight = "tonight"
	Daily   = "daily"
)

// By values: the owner's word, or core's own picks.
const (
	Manual = "manual"
	Auto   = "auto"
)

// Type values: what starts the entry.
const (
	TypeStart  = "start"
	TypeLaunch = "launch"
	TypeJob    = "job"
)

// Window is the AFK window, local clock times ("23:00" to "07:00").
type Window struct {
	Start string `json:"start"`
	End   string `json:"end"`
}

// DefaultWindow is the AFK window when local/schedule.json names none.
var DefaultWindow = Window{Start: "23:00", End: "07:00"}

// Entry is one line of the queue. A field added in bin/crow_queue.py is added here too:
// a write from Go drops the ones it does not know.
type Entry struct {
	ID        string `json:"id"`
	Type      string `json:"type"`
	By        string `json:"by"`
	When      string `json:"when"`
	NotBefore string `json:"not_before,omitempty"` // RFC 3339; empty: due at once
	Project   string `json:"project,omitempty"`
	Title     string `json:"title,omitempty"`
	Account   string `json:"account,omitempty"` // empty: the account policy picks

	// start: Ref is a Logics item to build, or Prompt the text of the run.
	Ref        string `json:"ref,omitempty"`
	Prompt     string `json:"prompt,omitempty"`
	At         string `json:"at,omitempty"` // daily: local HH:MM
	Created    string `json:"created,omitempty"`
	LastQueued string `json:"last_queued,omitempty"` // daily: last time the tick handed it over
	LastRun    string `json:"last_run,omitempty"`    // run id or launch entry id of that start
	LastError  string `json:"last_error,omitempty"`  // dispatch refused: retried next tick, unless Failed
	Failed     string `json:"failed,omitempty"`      // when it failed for good: it waits for Retry

	// launch: a refused launch to re-run.
	Kind     string   `json:"kind,omitempty"` // run or session
	Argv     []string `json:"argv,omitempty"`
	Cwd      string   `json:"cwd,omitempty"`
	Why      string   `json:"why,omitempty"`
	QueuedAt string   `json:"queued_at,omitempty"`

	// job: a file under <state>/afk.
	Job string `json:"job,omitempty"`
}

// rank orders entries: now first, then manual, then auto.
func (e Entry) rank() int {
	switch {
	case e.When == Now:
		return 0
	case e.By == Auto:
		return 2
	}
	return 1
}

// due says the entry may start at now. An unreadable not_before never does.
func (e Entry) due(now time.Time) bool {
	if e.NotBefore == "" {
		return true
	}
	t, err := time.Parse(time.RFC3339, e.NotBefore)
	return err == nil && !t.After(now)
}

// Actionable says a tick can move the entry at now: a due start that did not fail for good (a daily
// one tries again on its next day), or a launch that did not fail. No tick moves a job.
func (e Entry) Actionable(now time.Time) bool {
	switch e.Type {
	case TypeStart:
		return e.due(now) && (e.Failed == "" || e.When == Daily)
	case TypeLaunch:
		return e.Failed == ""
	}
	return false
}

// Store is the queue file, the AFK window (local/schedule.json, owner config) and the log
// of starts handed over.
type Store struct {
	Settings string
	Path     string
	Log      string
}

// NewStore places the queue under a state dir, <home>/local/state.
func NewStore(state string) Store {
	dir := filepath.Join(state, "queue")
	return Store{
		Settings: filepath.Join(filepath.Dir(state), "schedule.json"),
		Path:     filepath.Join(dir, "queue.json"),
		Log:      filepath.Join(dir, "started.jsonl"),
	}
}

// tickMu keeps one Tick at a time: a second one would start the same entries.
var tickMu sync.Mutex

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

// New is what a caller asks to queue.
type New struct {
	Project string `json:"project"`
	Ref     string `json:"ref,omitempty"`
	Prompt  string `json:"prompt,omitempty"`
	Title   string `json:"title,omitempty"`
	When    string `json:"when"`
	At      string `json:"at,omitempty"`
	Account string `json:"account,omitempty"`
	By      string `json:"by,omitempty"` // manual when empty
}

// ErrDuplicate is returned by Add for a Logics item already queued.
var ErrDuplicate = errors.New("already queued")

var refRE = regexp.MustCompile(`^[a-z]+_\d+$`)

// Add validates n, sets when it may start and saves it.
func (s Store) Add(n New, now time.Time) (Entry, error) {
	n.Project, n.Ref, n.Prompt = strings.TrimSpace(n.Project), strings.TrimSpace(n.Ref), strings.TrimSpace(n.Prompt)
	switch {
	case n.Project == "":
		return Entry{}, errors.New("project: required")
	case (n.Ref == "") == (n.Prompt == ""):
		return Entry{}, errors.New("give one of ref or prompt")
	case n.Ref != "" && !refRE.MatchString(n.Ref):
		return Entry{}, fmt.Errorf("ref %q is not a Logics id (item_123)", n.Ref)
	case n.By != "" && n.By != Manual && n.By != Auto:
		return Entry{}, errors.New("by must be manual or auto")
	case n.When != Daily && n.At != "":
		return Entry{}, errors.New("at only applies to daily")
	}
	st := Entry{Type: TypeStart, By: cmp.Or(n.By, Manual), Project: n.Project, Ref: n.Ref, Prompt: n.Prompt, Title: strings.TrimSpace(n.Title), When: n.When, Account: n.Account,
		Created: now.Format(time.RFC3339)}
	nb, err := s.NotBefore(n.When, n.At, now)
	if err != nil {
		return Entry{}, err
	}
	if !nb.IsZero() {
		st.NotBefore = nb.Format(time.RFC3339)
	}
	if n.When == Daily {
		st.At = n.At
	}
	if st.Title == "" {
		st.Title = cmp.Or(st.Ref, firstLine(st.Prompt))
	}
	id, err := newID()
	if err != nil {
		return Entry{}, err
	}
	st.ID = id
	return st, s.update(func(all []Entry) ([]Entry, error) {
		// Adding a failed start again replaces it.
		all = slices.DeleteFunc(all, func(e Entry) bool {
			return st.Ref != "" && e.Failed != "" && e.When != Daily && e.Ref == st.Ref && e.Project == st.Project
		})
		for _, e := range all {
			if st.Ref != "" && e.Ref == st.Ref && e.Project == st.Project {
				return nil, fmt.Errorf("%s of %s: %w (%s)", st.Ref, st.Project, ErrDuplicate, e.ID)
			}
		}
		return append(all, st), nil
	})
}

// NotBefore is the earliest start of a When value, zero for now and next. at is the daily HH:MM.
func (s Store) NotBefore(when, at string, now time.Time) (time.Time, error) {
	switch when {
	case Now, Next:
		return time.Time{}, nil
	case Tonight:
		w, err := s.Window()
		if err != nil {
			return time.Time{}, err
		}
		return TonightStart(now, w), nil
	case Daily:
		if !clockRE.MatchString(at) {
			return time.Time{}, errors.New("daily needs at as HH:MM")
		}
		return NextDaily(now, at), nil
	}
	return time.Time{}, errors.New("when must be now, next, tonight or daily")
}

// List returns the entries in start order: now, manual, auto, each in file order.
func (s Store) List() ([]Entry, error) {
	all, err := s.read()
	slices.SortStableFunc(all, func(a, b Entry) int { return cmp.Compare(a.rank(), b.rank()) })
	return all, err
}

// ErrFinal wraps a dispatch refusal that no later try can pass: the start is marked failed.
var ErrFinal = errors.New("cannot start")

// ErrNotFailed is returned by Retry and Dismiss for an entry that still waits for its turn.
var ErrNotFailed = errors.New("it did not fail: it is still queued")

// Retry queues a failed entry again, due at once.
func (s Store) Retry(id string) (Entry, error) {
	var out Entry
	err := s.update(func(all []Entry) ([]Entry, error) {
		i := slices.IndexFunc(all, func(e Entry) bool { return e.ID == id })
		switch {
		case i < 0:
			return nil, ErrNotFound
		case all[i].Failed == "":
			return nil, ErrNotFailed
		}
		all[i].Failed, all[i].LastError, all[i].NotBefore = "", "", ""
		out = all[i]
		return all, nil
	})
	return out, err
}

// ErrNotFound is returned by Cancel, Retry and Dismiss for an unknown id.
var ErrNotFound = errors.New("no queue entry with that id")

// Dismiss drops a failed entry. A daily one loses only its failure: it stays queued for its next day.
func (s Store) Dismiss(id string) (Entry, error) {
	var out Entry
	err := s.update(func(all []Entry) ([]Entry, error) {
		i := slices.IndexFunc(all, func(e Entry) bool { return e.ID == id })
		switch {
		case i < 0:
			return nil, ErrNotFound
		case all[i].Failed == "":
			return nil, ErrNotFailed
		}
		all[i].Failed, all[i].LastError = "", ""
		out = all[i]
		if out.When == Daily {
			return all, nil
		}
		return slices.Delete(all, i, i+1), nil
	})
	return out, err
}

// Cancel removes an entry.
func (s Store) Cancel(id string) (Entry, error) {
	var gone Entry
	err := s.update(func(all []Entry) ([]Entry, error) {
		i := slices.IndexFunc(all, func(e Entry) bool { return e.ID == id })
		if i < 0 {
			return nil, ErrNotFound
		}
		gone = all[i]
		return slices.Delete(all, i, i+1), nil
	})
	return gone, err
}

// DropJob removes the entry of an AFK job file; no entry is fine.
func (s Store) DropJob(file string) error {
	return s.update(func(all []Entry) ([]Entry, error) {
		return slices.DeleteFunc(all, func(e Entry) bool { return e.Type == TypeJob && e.Job == file }), nil
	})
}

type file struct {
	Version int     `json:"version"`
	Entries []Entry `json:"entries"`
}

// read needs no lock: a write replaces the file in one step.
func (s Store) read() ([]Entry, error) {
	b, err := os.ReadFile(s.Path)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var f file
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, fmt.Errorf("%s: %w", s.Path, err)
	}
	return f.Entries, nil
}

// update runs change on the entries under the lock shared with bin/crow_queue.py and writes
// the result. An error from change writes nothing.
func (s Store) update(change func([]Entry) ([]Entry, error)) error {
	if err := os.MkdirAll(filepath.Dir(s.Path), 0o755); err != nil {
		return err
	}
	lk, err := os.OpenFile(strings.TrimSuffix(s.Path, ".json")+".lock", os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer lk.Close() // releases the lock
	for {
		if err = syscall.Flock(int(lk.Fd()), syscall.LOCK_EX); err != syscall.EINTR {
			break
		}
	}
	if err != nil {
		return err
	}
	all, err := s.read()
	if err != nil {
		return err
	}
	if all, err = change(all); err != nil {
		return err
	}
	if all == nil {
		all = []Entry{}
	}
	b, err := json.MarshalIndent(file{1, all}, "", " ")
	if err != nil {
		return err
	}
	tmp := s.Path + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.Path)
}

func (s Store) logQueued(st Entry, ts time.Time) error {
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
		Entry
	}{ts.UTC().Format(time.RFC3339), st})
	_, err = f.Write(append(b, '\n'))
	return err
}

// Dispatch hands one start to crow-runs dispatch. ctx is afk for tonight starts.
type Dispatch func(st Entry, prompt, ctx string) (runOrQueueID string, err error)

// Report is what one tick did.
type Report struct {
	Queued []Entry  `json:"queued"`
	Failed []string `json:"failed,omitempty"`
}

// Tick hands every due start to dispatch, in queue order. It then leaves the queue; a daily
// one moves to its next day, once even after missed days. A refused dispatch keeps the entry
// and is retried on the next tick; one refused for good (ErrFinal) is marked failed and waits
// for Retry, a daily one for its next day. The queue is not locked during a dispatch, which may
// itself queue a launch.
func Tick(s Store, now time.Time, home string, d Dispatch) (Report, error) {
	var rep Report
	tickMu.Lock()
	defer tickMu.Unlock()
	all, err := s.List()
	if err != nil {
		return rep, err
	}
	for _, st := range all {
		if st.Type != TypeStart || !st.Actionable(now) {
			continue
		}
		ctx := "day"
		if st.When == Tonight {
			ctx = "afk"
		}
		id, err := d(st, PromptOf(home, st), ctx)
		if err != nil {
			st.LastError, st.Failed = err.Error(), ""
			if errors.Is(err, ErrFinal) {
				st.Failed = now.Format(time.RFC3339)
			}
			rep.Failed = append(rep.Failed, st.ID+": "+err.Error())
		} else {
			st.LastError, st.Failed, st.LastRun, st.LastQueued = "", "", id, now.Format(time.RFC3339)
			if lerr := s.logQueued(st, now); lerr != nil {
				rep.Failed = append(rep.Failed, st.ID+": log: "+lerr.Error())
			}
			rep.Queued = append(rep.Queued, st)
		}
		if uerr := s.settle(st, err == nil, now); uerr != nil {
			return rep, uerr
		}
	}
	return rep, nil
}

// settle saves what became of st. An entry cancelled meanwhile stays gone, one edited or
// rescheduled meanwhile keeps the change.
func (s Store) settle(st Entry, started bool, now time.Time) error {
	return s.update(func(all []Entry) ([]Entry, error) {
		i := slices.IndexFunc(all, func(e Entry) bool { return e.ID == st.ID })
		switch {
		case i < 0:
			return all, nil
		case started && st.When != Daily:
			return slices.Delete(all, i, i+1), nil
		case started || (st.Failed != "" && st.When == Daily):
			loc := now.Location()
			if t, err := time.Parse(time.RFC3339, st.NotBefore); err == nil {
				loc = t.Location()
			}
			all[i].NotBefore = NextDaily(now.In(loc), st.At).Format(time.RFC3339)
		}
		all[i].LastError, all[i].Failed = st.LastError, st.Failed
		all[i].LastRun, all[i].LastQueued = st.LastRun, st.LastQueued
		return all, nil
	})
}

// PromptOf is the run prompt of a start: its own text, or the build prompt of its item.
func PromptOf(home string, st Entry) string {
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
