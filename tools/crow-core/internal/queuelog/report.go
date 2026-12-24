package queuelog

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

// Triggers of a report.
const (
	Returned = "return" // the owner acts in Nest after Away without a sign
	Stopped  = "stop"   // no queue run is left and none started for Quiet
	Needs    = "needs"  // new items wait for the owner
	Landed   = "landed" // work landed and Floor passed since the last report
	Asked    = "asked"  // built on request, never sent
)

const (
	Away  = 2 * time.Hour
	Floor = 4 * time.Hour    // between two reports, outside the first three triggers
	Quiet = 10 * time.Minute // a review run starts within this time of the build it follows
)

// state is report.json. Times are RFC 3339, empty when never.
type state struct {
	Began     string `json:"began"`
	Seen      string `json:"seen,omitempty"`       // the owner's last sign, as of the last pass
	Last      string `json:"last,omitempty"`       // last report of any trigger
	LastStop  string `json:"last_stop,omitempty"`  // last report of a stop
	LastBack  string `json:"last_back,omitempty"`  // last report of a return
	Opened    string `json:"opened,omitempty"`     // end of the newest report the owner opened
	Active    bool   `json:"active,omitempty"`     // a queue run started since the last stop
	IdleSince string `json:"idle_since,omitempty"` // no queue run since
	Needs     bool   `json:"needs,omitempty"`      // items parked since the last report
	Back      bool   `json:"back,omitempty"`       // a return not reported yet
	Landed    bool   `json:"landed,omitempty"`     // a landing not reported yet
}

var stateMu sync.Mutex

func (s Store) load() (state, error) {
	var st state
	b, err := os.ReadFile(s.State)
	if errors.Is(err, os.ErrNotExist) {
		return st, nil
	}
	if err == nil {
		err = json.Unmarshal(b, &st)
	}
	return st, err
}

func (s Store) save(st state) error {
	b, err := json.MarshalIndent(st, "", " ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(s.State), 0o755); err != nil {
		return err
	}
	tmp := s.State + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.State)
}

// Usage is the quota left of an account at both ends of a window, in percent.
type Usage struct {
	Account    string  `json:"account"`
	WeekBefore float64 `json:"week_before"`
	WeekAfter  float64 `json:"week_after"`
}

// Next is what a project's belt starts next, or why it starts nothing.
type Next struct {
	Project string `json:"project"`
	Item    string `json:"item,omitempty"`
	Why     string `json:"why,omitempty"`
}

// Extra is what a report shows beyond the rows. A part nobody could read is left empty.
type Extra struct {
	Tokens func(ids []string, since time.Time) int64
	Usage  func(since, until time.Time) []Usage
	Next   func() []Next
}

// Deps are the outside calls of one pass. Summary may fail: the report then keeps its own line.
type Deps struct {
	Inputs    func() (Inputs, error)
	OwnerSeen func() time.Time
	Now       func() time.Time
	Extra     Extra
	Summary   func(body string) (string, error) // one Sonnet call
	Send      func(r Sent) error                // tells the owner
}

// Sent is one report that went out.
type Sent struct {
	Trigger string
	Path    string
	Summary string
	Figures Figures
}

// Pass logs the new rows, then sends the report a trigger asks for: at most one, nil without.
func (s Store) Pass(d Deps) (*Sent, error) {
	in, err := d.Inputs()
	if err != nil {
		return nil, err
	}
	now := d.Now() // after the read: no row is newer than the report
	fresh, err := s.Collect(in, now)
	if err != nil {
		return nil, err
	}
	stateMu.Lock()
	defer stateMu.Unlock()
	st, err := s.load()
	if err != nil {
		return nil, err
	}
	before := st
	st.observe(fresh, in.Runs, d.OwnerSeen(), now)
	if st != before { // kept first: a report that fails goes out on the next pass
		if err := s.save(st); err != nil {
			return nil, err
		}
	}
	trigger, since := st.due(now)
	if trigger == "" {
		return nil, nil
	}
	rows, err := s.loggedAfter(since)
	if err != nil {
		return nil, err
	}
	var out *Sent
	if len(rows) > 0 {
		f := Build(rows, since, now, trigger, d.Extra)
		if out, err = s.write(f, d.Summary); err != nil {
			return nil, err
		}
	}
	st.sent(trigger, now)
	if err := s.save(st); err != nil {
		return out, err
	}
	if out != nil && d.Send != nil {
		return out, d.Send(*out)
	}
	return out, nil
}

// observe takes the new rows and the owner's last sign into the state. The first pass only
// marks where the reports begin: the rows it logs are history.
func (st *state) observe(fresh []Row, runs []Run, seen, now time.Time) {
	if st.Began == "" {
		st.Began, st.Last = stamp(now), stamp(now)
		if !seen.IsZero() {
			st.Seen = stamp(seen)
		}
		fresh = nil
	}
	if last := parse(st.Seen); !seen.IsZero() && seen.After(last) {
		st.Back = st.Back || !last.IsZero() && seen.Sub(last) >= Away
		st.Seen = stamp(seen)
	}
	for _, r := range fresh {
		switch {
		case r.Action == Park:
			st.Needs = true
		case r.Action == Land:
			st.Landed = true
		case r.Action == Start && r.Source != "manual":
			st.Active, st.IdleSince = true, ""
		}
	}
	busy := false
	for _, r := range runs {
		busy = busy || r.Status == "running" && r.source() != "manual"
	}
	switch {
	case busy:
		st.Active, st.IdleSince = true, ""
	case st.Active && st.IdleSince == "":
		st.IdleSince = stamp(now)
	}
}

// due names the trigger that fires now and the start of its window.
func (st state) due(now time.Time) (string, time.Time) {
	began := parse(st.Began)
	from := func(s string) time.Time {
		if t := parse(s); t.After(began) {
			return t
		}
		return began
	}
	switch {
	case st.Back:
		return Returned, from(cmp.Or(st.Opened, st.LastBack))
	case st.Active && st.IdleSince != "" && now.Sub(parse(st.IdleSince)) >= Quiet:
		return Stopped, from(st.LastStop)
	case st.Needs:
		return Needs, from(st.Last)
	case st.Landed && now.Sub(parse(st.Last)) >= Floor:
		return Landed, from(st.Last)
	}
	return "", time.Time{}
}

// sent clears what the report of trigger covered. A return or a stop also covers the rows of
// the smaller triggers: their windows start no later.
func (st *state) sent(trigger string, now time.Time) {
	at := stamp(now)
	st.Last, st.Needs, st.Landed = at, false, false
	switch trigger {
	case Returned:
		st.Back, st.LastBack = false, at
	case Stopped:
		st.Active, st.IdleSince, st.LastStop = false, "", at
	}
}

// Open records that the owner opened the report that ends at until.
func (s Store) Open(until time.Time) error {
	stateMu.Lock()
	defer stateMu.Unlock()
	st, err := s.load()
	if err != nil || !until.After(parse(st.Opened)) {
		return err
	}
	st.Opened = stamp(until)
	return s.save(st)
}

func stamp(t time.Time) string { return t.UTC().Format(time.RFC3339) }

func parse(s string) time.Time {
	t, _ := time.Parse(time.RFC3339, s)
	return t
}

// Tally counts the ended runs of a group.
type Tally struct {
	Runs     int     `json:"runs"`
	Done     int     `json:"done"`
	Failed   int     `json:"failed"`
	Unpriced int     `json:"unpriced,omitempty"` // runs without a cost: left out of the sums
	CostUSD  float64 `json:"cost_usd"`
	MeanUSD  float64 `json:"mean_usd"`
	Seconds  int     `json:"seconds"`
}

func (t *Tally) add(r Row) {
	t.Runs++
	if r.Outcome == "done" {
		t.Done++
	} else {
		t.Failed++
	}
	t.Seconds += r.Seconds
	if r.CostUSD == nil {
		t.Unpriced++
		return
	}
	t.CostUSD += *r.CostUSD
	t.MeanUSD = t.CostUSD / float64(t.Runs-t.Unpriced)
}

// Group is a tally per project, source, or project and kind (the Work strip and the weekly
// kind table read the last one).
type Group struct {
	Project string `json:"project,omitempty"`
	Kind    string `json:"kind,omitempty"`
	Source  string `json:"source,omitempty"`
	Tally
	Landed int `json:"landed,omitempty"`
	Parked int `json:"parked,omitempty"`
}

// Figures is one report as data.
type Figures struct {
	Since    string  `json:"since"`
	Until    string  `json:"until"`
	Trigger  string  `json:"trigger"`
	Total    Tally   `json:"total"`
	Started  int     `json:"started"`
	Tokens   int64   `json:"tokens,omitempty"`
	Landed   []Row   `json:"landed"`
	Parked   []Row   `json:"parked"`
	Failed   []Row   `json:"failed"`
	Skipped  []Row   `json:"skipped"` // the last reason per item that did not start since
	Projects []Group `json:"projects"`
	Kinds    []Group `json:"kinds"`
	Sources  []Group `json:"sources"`
	Usage    []Usage `json:"usage,omitempty"`
	Next     []Next  `json:"next,omitempty"`
}

// itemID is the short id of a ref: records hold item_12 or item_12_with_its_slug.
var itemID = regexp.MustCompile(`^item_\d+`)

// Build turns the rows of a window into figures.
func Build(rows []Row, since, until time.Time, trigger string, x Extra) Figures {
	f := Figures{Since: stamp(since), Until: stamp(until), Trigger: trigger,
		Landed: []Row{}, Parked: []Row{}, Failed: []Row{}, Skipped: []Row{}}
	projects, kinds, sources := map[string]*Group{}, map[string]*Group{}, map[string]*Group{}
	get := func(m map[string]*Group, k string, g Group) *Group {
		if m[k] == nil {
			m[k] = &g
		}
		return m[k]
	}
	parked, skipped := map[string]Row{}, map[string]Row{}
	var ids []string
	for _, r := range rows {
		if r.time().After(until) {
			continue
		}
		p, item := get(projects, r.Project, Group{Project: r.Project}), r.Project+"/"+cmp.Or(itemID.FindString(r.Ref), r.Ref, r.Title, r.RunID)
		switch r.Action {
		case Start:
			f.Started++
			delete(skipped, item)
			delete(parked, item) // answered, or repaired
		case End:
			ids = append(ids, r.RunID)
			f.Total.add(r)
			p.add(r)
			get(kinds, r.Project+"/"+r.Kind, Group{Project: r.Project, Kind: cmp.Or(r.Kind, "none")}).add(r)
			get(sources, r.Source, Group{Source: r.Source}).add(r)
			if r.Outcome != "done" {
				f.Failed = append(f.Failed, r)
			}
		case Land:
			p.Landed++
			f.Landed = append(f.Landed, r)
			maps.DeleteFunc(parked, func(k string, x Row) bool {
				return k == item || x.Project == r.Project && x.Title != "" && x.Title == r.Title // same branch, run without a ref
			})
		case Park:
			parked[item] = r // the newest reason of the item
		case Skip:
			skipped[item] = r
		}
	}
	f.Parked, f.Skipped = values(parked), values(skipped)
	for _, r := range f.Parked {
		projects[r.Project].Parked++
	}
	f.Projects, f.Kinds, f.Sources = groups(projects), groups(kinds), groups(sources)
	if x.Tokens != nil && len(ids) > 0 {
		f.Tokens = x.Tokens(ids, since)
	}
	if x.Usage != nil {
		f.Usage = x.Usage(since, until)
	}
	if x.Next != nil {
		f.Next = x.Next()
	}
	return f
}

func values(m map[string]Row) []Row {
	out := make([]Row, 0, len(m))
	for _, r := range m {
		out = append(out, r)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].TS != out[j].TS {
			return out[i].TS < out[j].TS
		}
		return out[i].ID < out[j].ID
	})
	return out
}

func groups(m map[string]*Group) []Group {
	out := make([]Group, 0, len(m))
	for _, g := range m {
		out = append(out, *g)
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		return a.Project+"\x00"+a.Kind+"\x00"+a.Source < b.Project+"\x00"+b.Kind+"\x00"+b.Source
	})
	return out
}

// write saves the report as a note, with the two-line summary on top.
func (s Store) write(f Figures, summary func(string) (string, error)) (*Sent, error) {
	body, line := f.Markdown(), f.Line()
	if summary != nil {
		if t, err := summary(body); err == nil && strings.TrimSpace(t) != "" {
			line = twoLines(t)
		}
	}
	until := parse(f.Until)
	text := fmt.Sprintf("---\nkind: queue\ntrigger: %s\nsince: %q\nat: %q\n---\n# %s\n\n%s\n\n%s", f.Trigger, f.Since, f.Until, f.Title(), line, body)
	if err := os.MkdirAll(s.Dir, 0o755); err != nil {
		return nil, err
	}
	path := filepath.Join(s.Dir, until.Local().Format("2006-01-02 150405")+" Queue report.md")
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		return nil, err
	}
	return &Sent{Trigger: f.Trigger, Path: path, Summary: line, Figures: f}, nil
}

func twoLines(s string) string {
	var out []string
	for _, l := range strings.Split(strings.TrimSpace(s), "\n") {
		if l = strings.TrimSpace(l); l != "" && len(out) < 2 {
			out = append(out, l)
		}
	}
	return strings.Join(out, "\n")
}
