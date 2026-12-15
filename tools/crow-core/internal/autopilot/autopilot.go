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

// Item is a Ready backlog item.
type Item struct {
	Project string
	Ref     string
	Title   string
	Path    string
}

// Result is what a dispatch answered.
type Result struct {
	RunID, Account, QueueID string
}

// Deps are the outside calls of one tick, replaced in tests.
type Deps struct {
	Ready    func() ([]Item, error)                                      // Ready Logics items of every project
	Slots    func() (busy, max int, err error)                           // background slots in use and the cap
	Dispatch func(project, label, prompt, logics string) (Result, error) // crow-runs dispatch
	Notes    func(path string) string                                    // text of the item's Notes section
	Home     string                                                      // CROW_HOME, named in the prompt
	Now      func() time.Time
}

// Report is what one tick did.
type Report struct {
	Started []Decision `json:"started"`
	Skipped []string   `json:"skipped,omitempty"`
}

var blockedRE = regexp.MustCompile(`(?i)\b(skipped|blocked)\b`)

// Held says whether an item's Notes keep autopilot away from it.
func Held(notes string) bool { return blockedRE.MatchString(notes) }

// Tick starts, for each project with autopilot on, its next Ready item while a slot is
// free. One start per project per tick, newest Ready item first (the crow-ready order).
// An item autopilot started once is never started again.
func Tick(st Store, d Deps) (Report, error) {
	var rep Report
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
	past, err := st.Recent(0)
	if err != nil {
		return rep, err
	}
	done := map[string]bool{}
	for _, p := range past {
		done[p.Project+"/"+p.Ref] = true
	}
	for _, project := range on {
		if busy >= max {
			break
		}
		for _, it := range items {
			if it.Project != project || done[it.Project+"/"+it.Ref] {
				continue
			}
			if d.Notes != nil && Held(d.Notes(it.Path)) {
				rep.Skipped = append(rep.Skipped, it.Ref+": notes say skipped or blocked")
				continue
			}
			res, err := d.Dispatch(it.Project, "autopilot-"+it.Ref, prompt(d.Home, it), it.Ref)
			if err != nil {
				rep.Skipped = append(rep.Skipped, it.Ref+": "+err.Error())
				break // the project's account is refused now: try again next tick
			}
			dec := Decision{TS: d.Now().UTC().Format(time.RFC3339), Project: it.Project, Ref: it.Ref, Title: it.Title,
				RunID: res.RunID, Queued: res.QueueID, Account: res.Account,
				Reason: fmt.Sprintf("autopilot on, %d of %d slots busy, first Ready item", busy, max)}
			if err := st.record(dec); err != nil {
				return rep, err
			}
			rep.Started = append(rep.Started, dec)
			busy++
			break
		}
	}
	return rep, nil
}

func prompt(home string, it Item) string {
	return fmt.Sprintf(`Build the Logics backlog item %s (%s) of project %s.
Read %s/local/owner-prefs.md and the repo CLAUDE.md first, then the item.
Build what its acceptance criteria ask, on a branch, and run the repo's tests.
Never push, mail or post. Note any part you skip in the item's Notes and in your report.
Report what landed with commit ids and what was skipped and why.
`, it.Ref, it.Path, it.Project, home)
}
