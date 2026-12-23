package autopilot

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"time"
)

// The matcher (item_527) fills each free slot. The open project that is furthest behind its share
// goes first (stride scheduling: a start moves its counter by 1/weight, the smallest counter is
// next). Its startable items are tried in order, and the first that fits starts. The search ends after
// lookAhead items that no running run holds: those held by one do not count.

const (
	lookAhead  = 10 // candidates tried per project and slot
	maxFailed  = 3  // failed starts before a project waits for the next tick
	workWeight = 4.0
	ownWeight  = 1.0
)

// Hours are the hours work projects start in. A field left out keeps its default.
type Hours struct {
	Start string `json:"start,omitempty"` // "08:30"
	End   string `json:"end,omitempty"`   // "19:00"
	Days  []int  `json:"days,omitempty"`  // 0 is Sunday; Monday to Friday by default
}

// Fit is what crow-runs fit answers for one item.
type Fit struct {
	OK      bool   `json:"ok"`
	Account string `json:"account"`
	Why     string `json:"why"`
	At      string `json:"at"`    // expected start (RFC 3339), empty when nobody knows
	Clash   bool   `json:"clash"` // a running run may touch the same files
}

// Wait is an item the matcher skipped, with why and when it should start.
type Wait struct {
	Project string `json:"project"`
	Ref     string `json:"ref"`
	Title   string `json:"title,omitempty"`
	Why     string `json:"why"`
	At      string `json:"at,omitempty"`
}

// WaitList is the skipped items of the last tick.
type WaitList struct {
	TS    string `json:"ts"`
	Items []Wait `json:"items"`
}

// Weigh sets the share of one project.
func (s Store) Weigh(project string, weight float64) error {
	if !(weight > 0 && weight <= 100) {
		return errors.New("weight: a number above 0, 100 at most")
	}
	return s.change(project, func(f *flagFile, project string) {
		if f.Weights == nil {
			f.Weights = map[string]float64{}
		}
		f.Weights[project] = weight
	})
}

// Weights are the weights the owner set, by project.
func (s Store) Weights() (map[string]float64, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	f, err := s.read()
	return f.Weights, err
}

func (f flagFile) weight(project, scope string) float64 {
	if w := f.Weights[project]; w > 0 {
		return w
	}
	if scope == "work" {
		return workWeight
	}
	return ownWeight
}

// window reads the hours: minutes of the day, and the days.
func (h *Hours) window() (start, end int, days []int, err error) {
	start, end, days = 8*60+30, 19*60, []int{1, 2, 3, 4, 5}
	if h == nil {
		return
	}
	for text, at := range map[string]*int{h.Start: &start, h.End: &end} {
		if text == "" {
			continue
		}
		t, perr := time.Parse("15:04", text)
		if perr != nil {
			return 0, 0, nil, fmt.Errorf("hours: %q is not HH:MM", text)
		}
		*at = t.Hour()*60 + t.Minute()
	}
	if len(h.Days) > 0 {
		days = h.Days
	}
	if start >= end {
		err = errors.New("hours: start must be before end")
	}
	return
}

// open says whether work projects start at now, else when they do next.
func (h *Hours) open(now time.Time) (bool, time.Time, error) {
	start, end, days, err := h.window()
	if err != nil {
		return false, time.Time{}, err
	}
	at := now.Hour()*60 + now.Minute()
	if slices.Contains(days, int(now.Weekday())) && at >= start && at < end {
		return true, now, nil
	}
	for i := range 8 {
		t := time.Date(now.Year(), now.Month(), now.Day()+i, start/60, start%60, 0, 0, now.Location())
		if t.After(now) && slices.Contains(days, int(t.Weekday())) {
			return false, t, nil
		}
	}
	return false, time.Time{}, nil
}

// closed is the wait of a work item outside the hours, nil when its project may start now.
func (f flagFile) closed(it Item, now time.Time) (*Wait, error) {
	if it.Scope != "work" {
		return nil, nil
	}
	open, next, err := f.Hours.open(now)
	if err != nil || open {
		return nil, err
	}
	w := Wait{Project: it.Project, Ref: it.Ref, Title: it.Title, Why: "outside work hours"}
	if !next.IsZero() {
		w.At = next.Format(time.RFC3339)
	}
	return &w, nil
}

// shares are the stride counters, kept between ticks.
type shares struct {
	Now    float64            `json:"now"`    // counter of the last start
	Pass   map[string]float64 `json:"pass"`   // counter per project
	Active []string           `json:"active"` // projects that had something to start at the last tick
}

func (s Store) sharesFile() string { return filepath.Join(s.dir(), "shares.json") }
func (s Store) waitsFile() string  { return filepath.Join(s.dir(), "waits.json") }

func (s Store) loadShares() (shares, error) {
	sh := shares{}
	b, err := os.ReadFile(s.sharesFile())
	if err == nil {
		err = json.Unmarshal(b, &sh)
	} else if errors.Is(err, os.ErrNotExist) {
		err = nil
	}
	if err != nil {
		return sh, fmt.Errorf("%s: %w", s.sharesFile(), err)
	}
	if sh.Pass == nil {
		sh.Pass = map[string]float64{}
	}
	return sh, nil
}

// enter takes the projects that can start something. One that was away rejoins at the current
// counter: it gets its share from now on, not the starts it missed.
func (sh *shares) enter(projects []string) {
	for _, p := range projects {
		if _, known := sh.Pass[p]; !known || !slices.Contains(sh.Active, p) {
			sh.Pass[p] = max(sh.Pass[p], sh.Now)
		}
	}
	sh.Active = slices.Clone(projects)
}

func (sh *shares) charge(project string, weight float64) {
	sh.Now = max(sh.Now, sh.Pass[project])
	sh.Pass[project] += 1 / weight
}

func (sh *shares) leave(project string) {
	sh.Active = slices.DeleteFunc(sh.Active, func(p string) bool { return p == project })
}

// Waits are the items the last tick skipped, for the projects autopilot is on for.
func (s Store) Waits() (WaitList, error) {
	l := WaitList{Items: []Wait{}}
	on, err := s.On()
	if err != nil {
		return l, err
	}
	b, err := os.ReadFile(s.waitsFile())
	if errors.Is(err, os.ErrNotExist) {
		return l, nil
	}
	if err == nil {
		err = json.Unmarshal(b, &l)
	}
	l.Items = slices.DeleteFunc(l.Items, func(w Wait) bool { return !slices.Contains(on, w.Project) })
	return l, err
}

// ask runs Deps.Fit on the items.
func ask(d Deps, items []Item) ([]Fit, error) {
	if d.Fit == nil {
		return slices.Repeat([]Fit{{OK: true}}, len(items)), nil
	}
	fits, err := d.Fit(items)
	if err == nil && len(fits) != len(items) {
		err = fmt.Errorf("%d answers for %d items", len(fits), len(items))
	}
	if err != nil {
		return nil, fmt.Errorf("fit: %w", err)
	}
	return fits, nil
}

// look gives the items to try in order, until try says stop, lookAhead items without a clash were
// tried or none is left. Each batch is twice the last: few crow-runs calls on a long roadmap.
func look(d Deps, items []Item, try func(Item, Fit) (stop bool, err error)) error {
	for tried, size := 0, lookAhead; len(items) > 0 && tried < lookAhead; size *= 2 {
		batch := items[:min(len(items), size)]
		items = items[len(batch):]
		fits, err := ask(d, batch)
		if err != nil {
			return err
		}
		for i, it := range batch {
			if !fits[i].Clash {
				if tried++; tried > lookAhead {
					return nil
				}
			}
			if stop, err := try(it, fits[i]); stop || err != nil {
				return err
			}
		}
	}
	return nil
}

// fits is the first item of one project that could start now, and the waits of those before it. For the plan.
func (s Store) fits(d Deps, project string, free []Item) (*Item, map[string]Wait, error) {
	waits := map[string]Wait{}
	fileMu.Lock()
	f, err := s.read()
	fileMu.Unlock()
	if err != nil {
		return nil, waits, err
	}
	var next *Item
	err = look(d, free, func(it Item, fit Fit) (bool, error) {
		if it.Gate != GateLive {
			w, err := f.closed(it, d.Now())
			if err != nil {
				return false, err
			}
			if w != nil {
				waits[it.Ref] = *w
				return false, nil
			}
		}
		if fit.OK {
			next = &it
			return true, nil
		}
		waits[it.Ref] = Wait{Project: project, Ref: it.Ref, Title: it.Title, Why: fit.Why, At: fit.At}
		return false, nil
	})
	return next, waits, err
}

// tick is one pass over the open projects.
type tick struct {
	st        Store
	d         Deps
	rep       Report
	flags     flagFile
	ps        map[string]*parked
	items     []Item
	done      map[string]bool // started once, or failed in this tick
	failed    map[string]int  // failed starts per project
	waits     map[string]Wait
	busy, max int
}

// Tick fills the free slots with Ready items of the projects autopilot is on for, each in its own
// worktree. An item the gate holds (dependency not on main, owner gate, unlanded branch) never
// starts. An item autopilot started once is never started again, but for the next round of an answered
// prep item. Questions of parked items are posted first, whatever the flags and slots.
// A failed ask or start holds its own item, is named in Skipped and is tried again next tick.
func Tick(st Store, d Deps) (Report, error) {
	t := &tick{st: st, d: d, failed: map[string]int{}, waits: map[string]Wait{}}
	err := t.run()
	return t.rep, err
}

func (t *tick) skip(format string, a ...any) {
	t.rep.Skipped = append(t.rep.Skipped, fmt.Sprintf(format, a...))
}

func (t *tick) run() (err error) {
	if t.ps, err = t.st.loadParked(); err != nil {
		return err
	}
	t.rep.Skipped = collect(t.st, t.d, t.ps)
	changed, problems := refresh(t.ps, t.d)
	t.rep.Skipped = append(t.rep.Skipped, problems...)
	if changed {
		if err := t.st.saveParked(t.ps); err != nil {
			t.skip("answers: %v", err)
		}
	}
	on, err := t.st.On()
	if err != nil || len(on) == 0 {
		return err
	}
	fileMu.Lock()
	t.flags, err = t.st.read()
	fileMu.Unlock()
	if err != nil {
		return err
	}
	if _, _, _, err := t.flags.Hours.window(); err != nil {
		return err
	}
	if t.busy, t.max, err = t.d.Slots(); err != nil {
		return fmt.Errorf("slots: %w", err)
	}
	if t.items, err = t.d.Ready(); err != nil {
		return fmt.Errorf("ready: %w", err)
	}
	if t.done, err = startedSet(t.st); err != nil {
		return err
	}
	if t.busy < t.max {
		for _, p := range on {
			if err := offerLive(t.st, t.d, p, t.items, t.done, t.ps); err != nil {
				t.skip("%s live ask: %v", p, err)
			}
		}
	}
	if err := t.sweep(on); err != nil {
		t.skip("reset sweep: %v", err)
	}
	err = t.match(on)
	return errors.Join(err, t.saveWaits(on))
}

func (t *tick) free(project string) []Item {
	free, _ := candidates(t.st, project, t.items, t.done, t.ps, t.d.Now()) // held items: autopilot plan says why
	return free
}

// match starts items until the slots are full or nothing fits.
func (t *tick) match(on []string) error {
	sh, err := t.st.loadShares()
	if err != nil {
		return err
	}
	weight, open := map[string]float64{}, []string{}
	for _, p := range on {
		var yes, rest []Item // a live item the owner said yes to goes first, at any hour and off the shares
		for _, it := range t.free(p) {
			if it.Gate == GateLive {
				yes = append(yes, it)
			} else {
				rest = append(rest, it)
			}
		}
		if len(yes) > 0 {
			if _, err := t.first(yes); err != nil {
				return err
			}
		}
		if len(rest) == 0 {
			continue
		}
		weight[p] = t.flags.weight(p, rest[0].Scope)
		w, err := t.flags.closed(rest[0], t.d.Now())
		if err != nil {
			return err
		}
		if w == nil {
			open = append(open, p)
			continue
		}
		for _, it := range rest[:min(len(rest), lookAhead)] {
			w.Ref, w.Title = it.Ref, it.Title
			t.waits[key(p, it.Ref)] = *w
		}
	}
	sh.enter(open)
	for left := slices.Clone(open); len(left) > 0; {
		sort.SliceStable(left, func(i, j int) bool {
			a, b := left[i], left[j]
			if sh.Pass[a] != sh.Pass[b] {
				return sh.Pass[a] < sh.Pass[b]
			}
			return weight[a] > weight[b]
		})
		p := left[0]
		rest := slices.DeleteFunc(t.free(p), func(it Item) bool { return it.Gate == GateLive })
		started, err := t.first(rest)
		if started {
			sh.charge(p, weight[p])
		}
		if err != nil {
			return errors.Join(err, t.saveShares(sh))
		}
		if started {
			continue
		}
		left = left[1:]
		if t.busy < t.max { // nothing of it fits: it takes no share while it waits
			sh.leave(p)
		}
	}
	return t.saveShares(sh)
}

// first starts the first of the items that fits. The others before it get their expected start.
func (t *tick) first(items []Item) (bool, error) {
	started := false
	err := look(t.d, items, func(it Item, fit Fit) (bool, error) {
		k := key(it.Project, it.Ref)
		switch {
		case !fit.OK:
			t.waits[k] = Wait{Project: it.Project, Ref: it.Ref, Title: it.Title, Why: fit.Why, At: fit.At}
		case t.busy >= t.max:
			t.waits[k] = Wait{Project: it.Project, Ref: it.Ref, Title: it.Title, Why: fmt.Sprintf("all %d run slots are busy", t.max)}
		case t.failed[it.Project] >= maxFailed:
			return true, nil
		default:
			ok, err := t.start(it)
			if ok || err != nil {
				started = ok
				return true, err
			}
			t.failed[it.Project]++
			t.done[k] = true // not again in this tick
		}
		return false, nil
	})
	return started, err
}

// start dispatches one item. False without an error: refused, named in Skipped.
func (t *tick) start(it Item) (bool, error) {
	wt, k, round := Worktree(it.Ref), key(it.Project, it.Ref), 1
	if p := t.ps[k]; p != nil && p.Gate == GatePrep && it.Gate == GatePrep {
		round = p.Round + 1
	}
	more, err := gatePrompt(t.st, it, t.ps[k], round)
	if err != nil {
		t.skip("%s: %v", it.Ref, err)
		return false, nil
	}
	// The record goes first: a start without one could be started twice.
	before, gated := t.ps[k], it.Gate == GatePrep || it.Gate == GateLive
	restore := func() {
		if t.ps[k] = before; before == nil {
			delete(t.ps, k)
		}
	}
	if gated {
		t.ps[k] = &parked{Project: it.Project, Ref: it.Ref, Title: it.Title, Gate: it.Gate, State: stRunning, Round: round}
		if err := t.st.saveParked(t.ps); err != nil {
			restore()
			t.skip("%s: not started: %v", it.Ref, err)
			return false, nil
		}
	}
	res, err := t.d.Dispatch(it, label(it.Ref, round), prompt(t.d.Home, it, wt)+more, wt)
	if err != nil {
		t.waits[k] = Wait{Project: it.Project, Ref: it.Ref, Title: it.Title, Why: "start refused: " + err.Error()}
		t.skip("%s: %v", it.Ref, err)
		if gated {
			restore()
			if err := t.st.saveParked(t.ps); err != nil {
				t.skip("%s: held, its record still says started: %v", it.Ref, err)
			}
		}
		return false, nil
	}
	why := "first Ready item that fits"
	if it.Order != "" {
		why += " (" + it.Order + ")"
	}
	if round > 1 {
		why = fmt.Sprintf("your answer, round %d", round)
	} else if it.Gate == GateLive {
		why = "you said yes"
	}
	if it.Account != "" {
		why = "you said yes to the reset sweep of " + it.Account
	}
	dec := Decision{Gate: it.Gate, Kind: it.Kind, Source: it.Source,
		TS: t.d.Now().UTC().Format(time.RFC3339), Project: it.Project, Ref: it.Ref, Title: it.Title,
		RunID: res.RunID, Queued: res.QueueID, Account: res.Account,
		Reason: fmt.Sprintf("autopilot on, %d of %d slots busy, %s", t.busy, t.max, why)}
	t.done[k] = true
	delete(t.waits, k)
	t.busy++
	t.rep.Started = append(t.rep.Started, dec)
	return true, t.st.record(dec)
}

func (t *tick) saveShares(sh shares) error {
	b, err := json.Marshal(sh)
	if err != nil {
		return err
	}
	return writeFile(t.st.sharesFile(), append(b, '\n'))
}

// saveWaits keeps the skipped items for the API, in the gate order of each project.
func (t *tick) saveWaits(on []string) error {
	for _, it := range t.items {
		if w, ok := t.waits[key(it.Project, it.Ref)]; ok && slices.Contains(on, it.Project) {
			t.rep.Waits = append(t.rep.Waits, w)
		}
	}
	b, err := json.Marshal(WaitList{TS: t.d.Now().UTC().Format(time.RFC3339), Items: append([]Wait{}, t.rep.Waits...)})
	if err != nil {
		return err
	}
	return writeFile(t.st.waitsFile(), append(b, '\n'))
}

// Text is the one-line form of a wait.
func (w Wait) Text() string {
	return strings.TrimSpace(w.Why + startText(w.At))
}

func startText(at string) string {
	t, err := time.Parse(time.RFC3339, at)
	if err != nil {
		return ""
	}
	return ", expected start " + t.Local().Format("Mon 2 Jan 15:04")
}

// Text is the reasons of a hold on one line, with the expected start.
func (h Hold) Text() string { return strings.Join(h.Reasons, "; ") + startText(h.At) }
