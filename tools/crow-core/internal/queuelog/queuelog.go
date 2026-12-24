// Package queuelog keeps one log row per queue decision and builds the one report from it
// (item_532). Collect reads the records each part of the queue already keeps (run ledger,
// landings, matcher waits, parked asks), so a start has a row whoever made it.
package queuelog

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

// Actions of a row.
const (
	Start = "start" // a run started
	End   = "end"   // it ended, with its cost
	Skip  = "skip"  // the queue passed an item over
	Park  = "park"  // it waits for the owner
	Land  = "land"  // it is on main, or its MR branch is pushed
)

// Row is one decision. ID is stable: the same decision is never logged twice.
type Row struct {
	ID      string   `json:"id"`
	TS      string   `json:"ts"`
	Logged  string   `json:"logged"` // when the row was added: a landing or an end is logged after its TS
	Action  string   `json:"action"`
	Project string   `json:"project"`
	Ref     string   `json:"ref,omitempty"`
	Title   string   `json:"title,omitempty"`
	Source  string   `json:"source"` // now, next, tonight, daily, manual, autopilot, land, mission, or the item's own source
	Kind    string   `json:"kind,omitempty"`
	RunID   string   `json:"run_id,omitempty"`
	Account string   `json:"account,omitempty"`
	Outcome string   `json:"outcome,omitempty"`  // end: the run status; land: landed or pushed
	CostUSD *float64 `json:"cost_usd,omitempty"` // nil: unknown, or nothing spent yet
	Seconds int      `json:"seconds,omitempty"`
	Reason  string   `json:"reason,omitempty"`
	At      string   `json:"at,omitempty"` // skip: expected start
}

func (r Row) time() time.Time {
	t, _ := time.Parse(time.RFC3339, r.TS)
	return t
}

// logged is when the row was added.
func (r Row) logged() time.Time { return parse(orElse(r.Logged, r.TS)) }

// Run is one dispatched run: its ledger record, and its result once it ended.
type Run struct {
	ID, Project, Branch, Label, Ref, Kind, Account, By, Mission string

	Source                 string // the item's source, from the autopilot decision
	Auto                   bool   // autopilot picked it
	Started, Ended, Status string
	CostUSD                *float64
	Seconds                int
}

// Landing is one landing outcome.
type Landing struct{ TS, RunID, Project, Branch, State, Step, Reason string }

// Parked is one item that waits on an Inbox ask.
type Parked struct{ TS, Project, Ref, Title, Ask, Gate, Source string }

// Skipped is one entry the queue holds back now.
type Skipped struct{ Project, Ref, Title, Source, Why, At string }

// Inputs is what the queue parts have on record now.
type Inputs struct {
	Runs     []Run
	Landings []Landing
	Parked   []Parked
	Skipped  []Skipped
}

// Store is the log and the report state.
type Store struct{ Log, State, Dir string }

// NewStore places the log under a state dir, <home>/local/state. dir holds the report notes.
func NewStore(state, dir string) Store {
	q := filepath.Join(state, "queue")
	return Store{Log: filepath.Join(q, "log.jsonl"), State: filepath.Join(q, "report.json"), Dir: dir}
}

// Rows are the logged rows from since on (zero: all), oldest first. An unreadable line is left out.
func (s Store) Rows(since time.Time) ([]Row, error) {
	return s.read(func(r Row) bool { return !r.time().Before(since) })
}

// loggedAfter are the rows added after t, oldest first. The rows of a report that ended at t are out,
// and a row that came later with an older TS is in.
func (s Store) loggedAfter(t time.Time) ([]Row, error) {
	return s.read(func(r Row) bool { return r.logged().After(t) })
}

func (s Store) read(keep func(Row) bool) ([]Row, error) {
	f, err := os.Open(s.Log)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var out []Row
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for sc.Scan() {
		var r Row
		if json.Unmarshal(sc.Bytes(), &r) == nil && r.ID != "" && keep(r) {
			out = append(out, r)
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].time().Before(out[j].time()) })
	return out, sc.Err()
}

var (
	whenLabel = regexp.MustCompile(`^(now|next|tonight|daily)-`)
	digits    = regexp.MustCompile(`\d+`)
	// stageLabel is the label of a review or repair run: land-review-<branch slug>-<stamp>.
	stageLabel = regexp.MustCompile(`^land-(?:review|repair)-(.+)-[a-z0-9]+$`)
	unslug     = regexp.MustCompile(`[^a-z0-9]+`)
)

// source names what started r.
func (r Run) source() string {
	switch {
	case r.Source != "":
		return r.Source
	case r.Auto:
		return "autopilot"
	case strings.HasPrefix(r.Label, "land-"):
		return "land"
	case r.Mission != "":
		return "mission"
	}
	if m := whenLabel.FindStringSubmatch(r.Label); m != nil {
		return m[1]
	}
	if r.By == "auto" {
		return "auto"
	}
	return "manual"
}

// Collect adds the rows the log misses and returns them. A held item gets a new row only when
// its reason changes; numbers in a reason (a quota percentage) do not count as a change.
func (s Store) Collect(in Inputs, now time.Time) ([]Row, error) {
	old, err := s.Rows(time.Time{})
	if err != nil {
		return nil, err
	}
	have, lastSkip := map[string]bool{}, map[string]string{}
	for _, r := range old {
		have[r.ID] = true
		note(lastSkip, r)
	}
	var fresh []Row
	ts := stamp(now)
	add := func(r Row) {
		if t := r.time(); t.IsZero() || have[r.ID] {
			return
		}
		have[r.ID] = true
		r.Logged = ts
		fresh = append(fresh, r)
	}
	runs := map[string]Run{}
	for _, r := range in.Runs {
		runs[r.ID] = r
		row := Row{Project: r.Project, Ref: r.Ref, Title: r.Label, Source: r.source(), Kind: r.Kind, RunID: r.ID, Account: r.Account}
		st := row
		st.ID, st.TS, st.Action = "start:"+r.ID, r.Started, Start
		add(st)
		if r.Ended != "" {
			row.ID, row.TS, row.Action = "end:"+r.ID, r.Ended, End
			row.Outcome, row.CostUSD, row.Seconds = r.Status, r.CostUSD, r.Seconds
			add(row)
		}
	}
	for _, l := range in.Landings {
		r, ok := runs[l.RunID]
		if !ok { // landed by branch: its id is no run
			r = firstBuild(l, in.Runs)
		}
		row := Row{TS: l.TS, Project: l.Project, Ref: r.Ref, Title: l.Branch, Source: r.source(), Kind: r.Kind,
			RunID: l.RunID, Account: r.Account, Reason: l.Reason, Outcome: l.State, CostUSD: landCost(l, in.Runs)}
		switch l.State {
		case "landed", "pushed":
			row.Action = Land
		default: // needs, drafted
			row.Action = Park
			if l.Step != "" {
				row.Reason = l.Step + ": " + l.Reason
			}
		}
		row.ID = row.Action + ":" + l.RunID + ":" + l.TS
		add(row)
	}
	for _, p := range in.Parked {
		add(Row{ID: "park:" + p.Ask, TS: p.TS, Action: Park, Project: p.Project, Ref: p.Ref, Title: p.Title,
			Source: orElse(p.Source, "autopilot"), Outcome: "asked", Reason: p.Gate + ": ask " + p.Ask})
	}
	for _, r := range fresh {
		if r.Action == Start { // a skip after a start is a new one
			note(lastSkip, r)
		}
	}
	for _, k := range in.Skipped {
		key := k.Project + "/" + k.Ref
		if lastSkip[key] == digits.ReplaceAllString(k.Why, "#") {
			continue
		}
		add(Row{ID: "skip:" + key + ":" + ts, TS: ts, Action: Skip, Project: k.Project, Ref: k.Ref, Title: k.Title,
			Source: orElse(k.Source, "autopilot"), Reason: k.Why, At: k.At})
	}
	if len(fresh) == 0 {
		return nil, nil
	}
	sort.SliceStable(fresh, func(i, j int) bool { return fresh[i].time().Before(fresh[j].time()) })
	return fresh, s.append(fresh)
}

// note keeps the last skip reason of an item; a start clears it.
func note(last map[string]string, r Row) {
	k := r.Project + "/" + r.Ref
	switch r.Action {
	case Skip:
		last[k] = digits.ReplaceAllString(r.Reason, "#")
	case Start:
		delete(last, k)
	}
}

// stageOf is the branch slug in the label of a review or repair run, empty for any other run.
func stageOf(r Run) string {
	if m := stageLabel.FindStringSubmatch(r.Label); m != nil {
		return m[1]
	}
	return ""
}

// worked reports whether r ran on the branch of l before it landed.
func (l Landing) worked(r Run) bool {
	if l.Branch == "" || r.Project != l.Project || parse(r.Started).After(parse(l.TS)) {
		return false
	}
	return r.Branch == l.Branch || stageOf(r) == strings.Trim(unslug.ReplaceAllString(strings.ToLower(l.Branch), "-"), "-")
}

// firstBuild is the run that opened the branch of l: the oldest one that is no review or repair.
func firstBuild(l Landing, runs []Run) (first Run) {
	for _, r := range runs {
		if l.worked(r) && stageOf(r) == "" && (first.ID == "" || parse(r.Started).Before(parse(first.Started))) {
			first = r
		}
	}
	return first
}

// landCost sums the run of a landing with every run of its branch: builds, reviews and repairs.
func landCost(l Landing, runs []Run) *float64 {
	sum, known := 0.0, false
	for _, r := range runs {
		if (r.ID == l.RunID || l.worked(r)) && r.CostUSD != nil {
			sum, known = sum+*r.CostUSD, true
		}
	}
	if !known {
		return nil
	}
	return &sum
}

func (s Store) append(rows []Row) error {
	if err := os.MkdirAll(filepath.Dir(s.Log), 0o755); err != nil {
		return err
	}
	f, err := os.OpenFile(s.Log, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	var b strings.Builder
	for _, r := range rows {
		j, err := json.Marshal(r)
		if err != nil {
			return fmt.Errorf("row %s: %w", r.ID, err)
		}
		b.Write(append(j, '\n'))
	}
	_, err = f.WriteString(b.String())
	return err
}

func orElse(s, other string) string {
	if s == "" {
		return other
	}
	return s
}
