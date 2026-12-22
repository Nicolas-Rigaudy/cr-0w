// Package autopilot fills free background slots from the Ready backlog items of the
// projects the owner switched autopilot on for (item_445). It starts nothing itself: each
// start goes through crow-runs dispatch, which picks an allowed account and joins the
// launch queue when the account is full.
package autopilot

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
	"sync"
	"time"
)

// Store keeps the per-project flags (Dir/../autopilot.json, off by default) and the
// decision log (JSONL) that records each start with its reason.
type Store struct {
	Flags     string // local/autopilot.json
	Decisions string // local/state/autopilot/decisions.jsonl
}

// NewStore places both files under a CROW_HOME.
func NewStore(home string) Store {
	return Store{
		Flags:     filepath.Join(home, "local", "autopilot.json"),
		Decisions: filepath.Join(home, "local", "state", "autopilot", "decisions.jsonl"),
	}
}

var fileMu sync.Mutex

type flagFile struct {
	Projects map[string]bool `json:"projects"`
}

func (s Store) read() (flagFile, error) {
	f := flagFile{Projects: map[string]bool{}}
	b, err := os.ReadFile(s.Flags)
	if errors.Is(err, os.ErrNotExist) {
		return f, nil
	}
	if err != nil {
		return f, err
	}
	if err := json.Unmarshal(b, &f); err != nil {
		return f, fmt.Errorf("%s: %w", s.Flags, err)
	}
	if f.Projects == nil {
		f.Projects = map[string]bool{}
	}
	return f, nil
}

// On lists the projects autopilot is on for, sorted.
func (s Store) On() ([]string, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	f, err := s.read()
	if err != nil {
		return nil, err
	}
	var out []string
	for p, on := range f.Projects {
		if on {
			out = append(out, p)
		}
	}
	sort.Strings(out)
	return out, nil
}

// Set switches autopilot on or off for one project. Off removes the key.
func (s Store) Set(project string, on bool) error {
	project = strings.TrimSpace(project)
	if project == "" {
		return errors.New("project: required")
	}
	fileMu.Lock()
	defer fileMu.Unlock()
	f, err := s.read()
	if err != nil {
		return err
	}
	if on {
		f.Projects[project] = true
	} else {
		delete(f.Projects, project)
	}
	b, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(s.Flags), 0o755); err != nil {
		return err
	}
	tmp := s.Flags + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.Flags)
}

// Decision is one autopilot start: what, where and why.
type Decision struct {
	TS      string `json:"ts"`
	Project string `json:"project"`
	Ref     string `json:"ref"`
	Title   string `json:"title,omitempty"`
	RunID   string `json:"run_id,omitempty"`
	Queued  string `json:"queue_id,omitempty"`
	Account string `json:"account,omitempty"`
	Reason  string `json:"reason"`
	Gate    string `json:"gate,omitempty"`
	Kind    string `json:"kind,omitempty"`
	Source  string `json:"source,omitempty"`
}

// Line is the one-line Desk text of a decision.
func (d Decision) Line() string {
	what := "started " + d.Ref
	if d.Queued != "" {
		what = "queued " + d.Ref
	}
	if d.Account != "" {
		what += " on " + d.Account
	}
	return fmt.Sprintf("Autopilot %s: %s (%s)", d.Project, what, d.Reason)
}

func (s Store) record(d Decision) error {
	fileMu.Lock()
	defer fileMu.Unlock()
	if err := os.MkdirAll(filepath.Dir(s.Decisions), 0o755); err != nil {
		return err
	}
	f, err := os.OpenFile(s.Decisions, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	b, _ := json.Marshal(d)
	_, err = f.Write(append(b, '\n'))
	return err
}

// Recent returns the last n decisions, oldest first.
func (s Store) Recent(n int) ([]Decision, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	return s.readDecisions(n)
}

func (s Store) readDecisions(n int) ([]Decision, error) {
	f, err := os.Open(s.Decisions)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var all []Decision
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for sc.Scan() {
		var d Decision
		if json.Unmarshal(sc.Bytes(), &d) == nil && d.Ref != "" {
			all = append(all, d)
		}
	}
	if n > 0 && len(all) > n {
		all = all[len(all)-n:]
	}
	return all, sc.Err()
}

// Item is a Ready backlog item, with the gate's verdict (crow-ready json --gate, item_498).
type Item struct {
	Project string
	Ref     string
	Title   string
	Path    string
	Held    []string // reasons the gate holds it: dependency not on main, owner gate, unlanded branch
	Order   string   // why it sits where it does: roadmap, then request backlog order
	Gate    string   // unattended (also when empty), prep, live or owner (gates.go)
	Kind    string   // work kind of the item header, empty when unset
	Source  string   // where the item came from ("github#12"), empty when unset
}

// Result is what a dispatch answered.
type Result struct {
	RunID, Account, QueueID string
}

// Deps are the outside calls of one tick, replaced in tests.
type Deps struct {
	Ready    func() ([]Item, error)                                                // Ready items in gate order
	Slots    func() (busy, max int, err error)                                     // background slots in use and the cap
	Dispatch func(project, label, prompt, logics, worktree string) (Result, error) // crow-runs dispatch
	Home     string                                                                // CROW_HOME, named in the prompt
	Now      func() time.Time
	PostAsk  func(AskDoc) (string, error)      // posts an Inbox ask, returns its id; nil: none is posted
	AskState func(id string) (AskReply, error) // reads an ask; nil: answers are not read
	DocDir   string                            // where the merged questions doc goes; empty: the autopilot state folder
}

// Report is what one tick did.
type Report struct {
	Started []Decision `json:"started"`
	Skipped []string   `json:"skipped,omitempty"`
}

// Hold is one Ready item the gate keeps back, with why.
type Hold struct {
	Ref     string   `json:"ref"`
	Title   string   `json:"title,omitempty"`
	Reasons []string `json:"reasons"`
}

// Plan is what the next tick would do for one project. It starts nothing.
type Plan struct {
	Project string `json:"project"`
	On      bool   `json:"on"`
	Next    *Item  `json:"next,omitempty"`
	Held    []Hold `json:"held"`
}

var itemNum = regexp.MustCompile(`^item_(\d+)`)

// Worktree is the run's own worktree name: <repo>.wt/<name> on branch mission/<name>.
func Worktree(ref string) string {
	if m := itemNum.FindStringSubmatch(ref); m != nil {
		return "item-" + m[1] + "-autopilot"
	}
	return strings.ReplaceAll(ref, "_", "-") + "-autopilot"
}

// candidates splits a project's Ready items into the first startable one and the held ones,
// in the gate order (roadmap, then request backlog, then crow-ready order). An item the owner
// just answered goes first.
func candidates(st Store, project string, items []Item, started map[string]bool, ps map[string]*parked, now time.Time) (*Item, []Hold) {
	next, answered := -1, false
	waits := make([][]string, len(items))
	for i, it := range items {
		if it.Project != project {
			continue
		}
		var head bool
		head, waits[i] = verdict(st, it, ps[key(project, it.Ref)], started[key(project, it.Ref)], now)
		if len(waits[i]) == 0 && (next < 0 || head && !answered) {
			next, answered = i, head
		}
	}
	var held []Hold
	for i, it := range items {
		if it.Project != project || i == next {
			continue
		}
		why := waits[i]
		if len(why) == 0 {
			why = []string{"after " + items[next].Ref}
		}
		held = append(held, Hold{Ref: it.Ref, Title: it.Title, Reasons: why})
	}
	if next < 0 {
		return nil, held
	}
	return &items[next], held
}

func startedSet(st Store) (map[string]bool, error) {
	past, err := st.Recent(0)
	if err != nil {
		return nil, err
	}
	done := map[string]bool{}
	for _, p := range past {
		done[p.Project+"/"+p.Ref] = true
	}
	return done, nil
}

// PlanFor says what autopilot would start next for project and why each other Ready item
// waits. Read only: no dispatch, no decision recorded.
func PlanFor(st Store, d Deps, project string) (Plan, error) {
	p := Plan{Project: project, Held: []Hold{}}
	if d.Now == nil {
		d.Now = time.Now
	}
	on, err := st.On()
	if err != nil {
		return p, err
	}
	for _, o := range on {
		p.On = p.On || o == project
	}
	items, err := d.Ready()
	if err != nil {
		return p, fmt.Errorf("ready: %w", err)
	}
	done, err := startedSet(st)
	if err != nil {
		return p, err
	}
	ps, err := st.loadParked()
	if err != nil {
		return p, err
	}
	refresh(ps, d) // an ask it cannot read shows as waiting; the tick logs why
	p.Next, p.Held = candidates(st, project, items, done, ps, d.Now())
	return p, nil
}

// Tick starts, for each project with autopilot on, its next startable Ready item while a slot
// is free: one start per project per tick, in the gate order, each in its own worktree. An item
// the gate holds (dependency not on main, owner gate, unlanded branch) never starts.
// An item autopilot started once is never started again, but for the next round of an answered
// prep item. Questions of parked items are posted first, whatever the flags and slots.
// A failed ask or start holds its own item, is named in Skipped and is tried again next tick.
func Tick(st Store, d Deps) (Report, error) {
	var rep Report
	ps, err := st.loadParked()
	if err != nil {
		return rep, err
	}
	rep.Skipped = collect(st, d, ps)
	changed, problems := refresh(ps, d)
	rep.Skipped = append(rep.Skipped, problems...)
	if changed {
		if err := st.saveParked(ps); err != nil {
			rep.Skipped = append(rep.Skipped, "answers: "+err.Error())
		}
	}
	on, err := st.On()
	if err != nil || len(on) == 0 {
		return rep, err
	}
	busy, max, err := d.Slots()
	if err != nil {
		return rep, fmt.Errorf("slots: %w", err)
	}
	if busy >= max {
		return rep, nil
	}
	items, err := d.Ready()
	if err != nil {
		return rep, fmt.Errorf("ready: %w", err)
	}
	done, err := startedSet(st)
	if err != nil {
		return rep, err
	}
	for _, project := range on {
		if busy >= max {
			break
		}
		if err := offerLive(st, d, project, items, done, ps); err != nil {
			rep.Skipped = append(rep.Skipped, project+" live ask: "+err.Error())
		}
		it, _ := candidates(st, project, items, done, ps, d.Now()) // held items: crow-core autopilot plan says why
		if it == nil {
			continue
		}
		wt, k, round := Worktree(it.Ref), key(project, it.Ref), 1
		if p := ps[k]; p != nil && p.Gate == GatePrep && it.Gate == GatePrep {
			round = p.Round + 1
		}
		more, err := gatePrompt(st, *it, ps[k], round)
		if err != nil {
			rep.Skipped = append(rep.Skipped, it.Ref+": "+err.Error())
			continue
		}
		// The record goes first: a start without one could be started twice.
		before, gated := ps[k], it.Gate == GatePrep || it.Gate == GateLive
		restore := func() {
			if ps[k] = before; before == nil {
				delete(ps, k)
			}
		}
		if gated {
			ps[k] = &parked{Project: project, Ref: it.Ref, Title: it.Title, Gate: it.Gate, State: stRunning, Round: round}
			if err := st.saveParked(ps); err != nil {
				restore()
				rep.Skipped = append(rep.Skipped, it.Ref+": not started: "+err.Error())
				continue
			}
		}
		res, err := d.Dispatch(it.Project, label(it.Ref, round), prompt(d.Home, *it, wt)+more, it.Ref, wt)
		if err != nil {
			rep.Skipped = append(rep.Skipped, it.Ref+": "+err.Error())
			if gated {
				restore()
				if err := st.saveParked(ps); err != nil {
					rep.Skipped = append(rep.Skipped, it.Ref+": held, its record still says started: "+err.Error())
				}
			}
			continue // the project's account is refused now: try again next tick
		}
		why := "first Ready item"
		if it.Order != "" {
			why += " (" + it.Order + ")"
		}
		if round > 1 {
			why = fmt.Sprintf("your answer, round %d", round)
		} else if it.Gate == GateLive {
			why = "you said yes"
		}
		dec := Decision{Gate: it.Gate, Kind: it.Kind, Source: it.Source,
			TS: d.Now().UTC().Format(time.RFC3339), Project: it.Project, Ref: it.Ref, Title: it.Title,
			RunID: res.RunID, Queued: res.QueueID, Account: res.Account,
			Reason: fmt.Sprintf("autopilot on, %d of %d slots busy, %s", busy, max, why)}
		if err := st.record(dec); err != nil {
			return rep, err
		}
		done[it.Project+"/"+it.Ref] = true
		rep.Started = append(rep.Started, dec)
		busy++
	}
	return rep, nil
}

func prompt(home string, it Item, worktree string) string {
	return fmt.Sprintf(`Build the Logics backlog item %s (%s) of project %s.
Read %s/local/owner-prefs.md first, then the repo CLAUDE.md, then the item.
You run in your own worktree (%s, branch mission/%s). Work and commit only there.
End state: the item's acceptance criteria are met on the branch, the repo's tests pass, everything is committed.
The item records its progress and the branch name and stays open: it closes once on main.
Never push, merge, mail or post. Note any part you skip in the item's Notes and in your report.
Report each acceptance criterion with its evidence, the commit ids, and what was skipped and why.
`, it.Ref, it.Path, it.Project, home, worktree, worktree)
}
