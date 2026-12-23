// Package land puts the commits of finished autopilot runs on main for personal projects
// (item_275). It runs in the core process with git only: no Claude, no prompt. Landing has
// its own per-project flag (local/land.json), off by default, apart from the autopilot flag.
// Runs of a personal project with `land: auto` need no flag (auto.go, item_552); off holds them.
// Steps: rebase the run branch on main (origin/main when the repo has a remote), the project's
// own check commands (none declared: not landed), a fast-forward check, the pre-push check,
// push tip:main, then fast-forward the local main. Any failure stops before main moves and records a needs outcome with its step.
// Before that, a finished run goes through the stage (stage.go, item_529): a review run, then at most one repair run.
// A work project is never landed: its branch is rebased and checked, then drafted to the Inbox.
package land

import (
	"bufio"
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Steps a landing can stop at, named in the needs row.
const (
	StepWorktree  = "worktree" // the run worktree has uncommitted changes or is gone
	StepMainDirty = "main-dirty"
	StepFetch     = "fetch"
	StepDiverged  = "main-diverged" // local main and origin main both have commits the other lacks
	StepRebase    = "rebase"
	StepCheck     = "check"
	StepMerge     = "merge" // main cannot fast-forward to the run tip
	StepPrepush   = "prepush"
	StepPush      = "push"
	StepScope     = "scope"  // a work project: never landed
	StepReview    = "review" // the review run failed or gave no verdict
	StepRepair    = "repair" // the repair run failed
	StepDraft     = "draft"  // a work branch: its MR draft or its push
)

// maxRounds caps the rebase and checks of one landing when main moves meanwhile.
const maxRounds = 4

// Label is the dispatch label prefix of autopilot runs (autopilot.Tick).
const Label = "autopilot-"

// Store keeps the per-project land flags and the landing log.
type Store struct {
	Flags string // local/land.json
	Log   string // local/state/autopilot/landings.jsonl
	Stage string // local/state/autopilot/land-stage.json, the branches on their way (stage.go)
	Auto  string // local/state/autopilot/auto-land.json, activation times and kept branches (auto.go)
}

// NewStore places both files under a CROW_HOME.
func NewStore(home string) Store {
	return Store{
		Flags: filepath.Join(home, "local", "land.json"),
		Log:   filepath.Join(home, "local", "state", "autopilot", "landings.jsonl"),
		Stage: filepath.Join(home, "local", "state", "autopilot", "land-stage.json"),
		Auto:  filepath.Join(home, "local", "state", "autopilot", "auto-land.json"),
	}
}

var fileMu sync.Mutex

type flagFile struct {
	Projects  map[string]bool `json:"projects"`
	DirtyWait *int            `json:"dirty_wait_minutes,omitempty"` // see DirtyWait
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

// DirtyWait is how long a landing waits for a dirty main checkout before it asks:
// dirty_wait_minutes in the flags file, 15 when absent. 0 asks at once.
func (s Store) DirtyWait() (time.Duration, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	f, err := s.read()
	if err != nil || f.DirtyWait == nil {
		return 15 * time.Minute, err
	}
	return time.Duration(max(*f.DirtyWait, 0)) * time.Minute, nil
}

// On lists the projects landing is on for, sorted.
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

// Set switches landing on or off for one project. Off is kept: it also holds a `land: auto` project.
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
	f.Projects[project] = on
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

// Outcome is one landing attempt. State is landed or needs; Step names where a needs stopped.
// A work branch ends as drafted (its MR draft is in the Inbox), then pushed on the owner's OK.
type Outcome struct {
	TS      string   `json:"ts"`
	RunID   string   `json:"run_id"`
	Project string   `json:"project"`
	Branch  string   `json:"branch,omitempty"`
	Main    string   `json:"main,omitempty"`
	State   string   `json:"state"`
	Step    string   `json:"step,omitempty"`
	Reason  string   `json:"reason,omitempty"`
	Commit  string   `json:"commit,omitempty"`
	Pushed  bool     `json:"pushed,omitempty"`
	Auto    bool     `json:"auto,omitempty"`    // it went by itself, no tap (auto.go)
	Commits int      `json:"commits,omitempty"` // commits a landing put on main
	Check   string   `json:"check,omitempty"`   // the check commands that passed on them
	Steps   []string `json:"steps,omitempty"`

	tip   string // the branch after its rebase, empty when the landing stopped before it
	files string // the uncommitted files that stopped it at StepMainDirty
}

// Line is the one-line log text of an outcome.
func (o Outcome) Line() string {
	what := "run " + short(o.RunID)
	if strings.HasPrefix(o.RunID, manualID) {
		what = "branch " + o.Branch
	}
	switch o.State {
	case "landed":
		if o.Auto {
			return fmt.Sprintf("land %s: %s landed by itself on %s as %s: %d commits of %s, check green (%s)",
				o.Project, what, o.Main, short(o.Commit), o.Commits, o.Branch, o.Check)
		}
		return fmt.Sprintf("land %s: %s landed on %s as %s", o.Project, what, o.Main, short(o.Commit))
	case "drafted", "pushed":
		return fmt.Sprintf("land %s: %s %s: %s", o.Project, what, o.State, o.Reason)
	}
	return fmt.Sprintf("land %s: %s needs you at %s: %s", o.Project, what, o.Step, o.Reason)
}

func short(s string) string {
	if len(s) > 8 {
		return s[:8]
	}
	return s
}

// Record appends one landing outcome to the log.
func (s Store) Record(o Outcome) error {
	fileMu.Lock()
	defer fileMu.Unlock()
	if err := os.MkdirAll(filepath.Dir(s.Log), 0o755); err != nil {
		return err
	}
	f, err := os.OpenFile(s.Log, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	b, _ := json.Marshal(o)
	_, err = f.Write(append(b, '\n'))
	return err
}

// Outcomes returns the latest outcome of each run, by run id.
func (s Store) Outcomes() (map[string]Outcome, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	out := map[string]Outcome{}
	f, err := os.Open(s.Log)
	if errors.Is(err, os.ErrNotExist) {
		return out, nil
	}
	if err != nil {
		return nil, err
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for sc.Scan() {
		var o Outcome
		if json.Unmarshal(sc.Bytes(), &o) == nil && o.RunID != "" {
			out[o.RunID] = o
		}
	}
	return out, sc.Err()
}

// Run is a finished dispatch run (crow-runs dispatch section, finished rows).
type Run struct {
	RunID, Project, Label, Status, Cwd string
	Ref                                string // its linked Logics item, empty when it has none
	Branch, Main                       string // from its shipping block
	Unpushed, Unlanded                 int
	Dismissed                          bool
	Unclear                            string // why the branch of its commits is not known, empty when it is
	Ended                              string // RFC 3339
	Auto                               bool   // crow-runs clears it to land by itself (land_auto)
	AutoWhy                            string // why not
}

// Project is a registry entry. Check holds the repo's own check commands (check in projects.yaml),
// Hook the commands run in its main checkout once a branch landed (land_hook).
type Project struct {
	Name, Path, Scope string
	Land              string // auto or ask (land in projects.yaml), empty for a work project
	Check, Hook       []string
}

// Deps are the outside calls of one land tick, replaced in tests.
type Deps struct {
	Finished func() ([]Run, error)
	Projects func() ([]Project, error)
	Check    func(cmds []string, cwd string) (string, error)  // runs the project's check commands; the failed checks on failure
	Prepush  func(cwd, stdin string) (string, error)          // bin/crow-prepush-check fed a pre-push line
	StopOld  func(cwd string) error                           // stops the commands a cut landing left running in cwd, nil: none
	Git      func(cwd string, args ...string) (string, error) // nil: run git
	Now      func() time.Time
	Stage    StageDeps
	Veto     func() (step, why string) // asked right before main moves, a cause stops the landing; nil: none
}

// Report is what one land tick did.
type Report struct {
	Outcomes []Outcome `json:"outcomes"`
	Held     []string  `json:"held,omitempty"`  // runs to land, left for later while a core restart waits
	Notes    []string  `json:"notes,omitempty"` // starts, hook results and retries, one line each
}

// One landing per project at a time, shared by the tick and the owner's tap.
var running = struct {
	sync.Mutex
	byProject map[string]Progress
	hold      bool // a core restart waits: start no landing
}{byProject: map[string]Progress{}}

// Progress is one landing in flight: its run, the step it is at (a Step constant, empty before
// the first) and when it started.
type Progress struct {
	RunID, Project, Step string
	Since                time.Time
}

// Hold stops new landings from starting (a core restart waits) or lifts the hold.
func Hold(on bool) {
	running.Lock()
	defer running.Unlock()
	running.hold = on
}

// Held reports whether a waiting core restart keeps new landings from starting.
func Held() bool {
	running.Lock()
	defer running.Unlock()
	return running.hold
}

// Work names the landings in progress, one line each, by project.
func Work() []string {
	running.Lock()
	defer running.Unlock()
	var out []string
	for _, p := range slices.Sorted(maps.Keys(running.byProject)) {
		out = append(out, fmt.Sprintf("landing of run %s (%s)", running.byProject[p].RunID, p))
	}
	return out
}

// TryStart claims the project for one landing; false when another one runs or a restart waits.
func TryStart(project, runID string) bool {
	running.Lock()
	defer running.Unlock()
	if _, busy := running.byProject[project]; busy || running.hold {
		return false
	}
	running.byProject[project] = Progress{RunID: runID, Project: project, Since: time.Now()}
	return true
}

// Finish releases the project claimed by TryStart.
func Finish(project string) {
	running.Lock()
	defer running.Unlock()
	delete(running.byProject, project)
}

// Landing is the progress of every landing in flight, by run id.
func Landing() map[string]Progress {
	running.Lock()
	defer running.Unlock()
	out := map[string]Progress{}
	for _, p := range running.byProject {
		out[p.RunID] = p
	}
	return out
}

// at names the step the landing is at. A landing nobody claimed (tests) shows nowhere.
func (l *lander) at(step string) {
	running.Lock()
	defer running.Unlock()
	if p, ok := running.byProject[l.run.Project]; ok && p.RunID == l.run.RunID {
		p.Step = step
		running.byProject[l.run.Project] = p
	}
}

// Refusals of a landing asked by the owner.
var (
	ErrUnknown = errors.New("no finished run with that id")
	ErrScope   = errors.New("only a personal project is landed")
	ErrNothing = errors.New("nothing to land")
	ErrHeld    = errors.New("a core restart waits")
	ErrUnclear = errors.New("the branch of its commits is not known")
	ErrLoading = errors.New("the projects are still loading, try again in a few seconds")
)

// Find resolves a finished run and its project for a landing the owner asked for. Unlike the
// tick, it takes any finished run of a personal project, whatever its label, flag or past try.
func Find(d Deps, runID string) (Run, Project, error) {
	runs, err := d.Finished()
	if err != nil {
		return Run{}, Project{}, err
	}
	var r Run
	found := false
	for _, x := range runs {
		if x.RunID == runID {
			r, found = x, true
			break
		}
	}
	if !found {
		return Run{}, Project{}, ErrUnknown
	}
	projects, err := d.Projects()
	if err != nil {
		return r, Project{}, err
	}
	var p Project
	for _, x := range projects {
		if x.Name == r.Project {
			p = x
		}
	}
	if p.Scope != "personal" {
		return r, p, ErrScope
	}
	if r.Unclear != "" {
		return r, p, fmt.Errorf("%w: %s", ErrUnclear, r.Unclear)
	}
	if r.Unlanded == 0 && r.Unpushed == 0 {
		return r, p, ErrNothing
	}
	return r, p, nil
}

type lander struct {
	d     Deps
	run   Run
	check []string // the project's check commands
	stay  bool     // a work branch: rebase and check, main and the remote stay as they are
	steps []string
	count int    // commits the tip adds to main
	tip   string // the branch after its last rebase here
	files string // the files that block the main checkout
}

func (l *lander) git(cwd string, args ...string) (string, error) {
	if l.d.Git != nil {
		return l.d.Git(cwd, args...)
	}
	return Git(cwd, args...)
}

// Git runs git in cwd with no terminal prompt and no editor.
func Git(cwd string, args ...string) (string, error) {
	c := exec.Command("git", args...)
	c.Dir = cwd
	c.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0", "GIT_EDITOR=true", "GIT_SEQUENCE_EDITOR=true", "GIT_ASKPASS=true", "SSH_ASKPASS=true")
	c.Stdin = nil
	var out, errb bytes.Buffer
	c.Stdout, c.Stderr = &out, &errb
	err := c.Run()
	if err != nil {
		msg := strings.TrimSpace(errb.String())
		if msg == "" {
			msg = strings.TrimSpace(out.String())
		}
		return strings.TrimSpace(out.String()), fmt.Errorf("git %s: %s", strings.Join(args, " "), firstLine(msg, err.Error()))
	}
	return strings.TrimSpace(out.String()), nil
}

func firstLine(s, fallback string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return fallback
	}
	if i := strings.IndexByte(s, '\n'); i >= 0 {
		s = s[:i]
	}
	if len(s) > 200 {
		s = s[:200]
	}
	return s
}

func (l *lander) log(step string) { l.steps = append(l.steps, step) }

// Land runs the steps for one run. Main moves only once every check passed and the push
// (when the repo has a remote) went through.
func Land(r Run, p Project, d Deps) Outcome {
	now := time.Now
	if d.Now != nil {
		now = d.Now
	}
	l := &lander{d: d, run: r, check: p.Check}
	o := Outcome{TS: now().UTC().Format(time.RFC3339), RunID: r.RunID, Project: r.Project, Branch: r.Branch, Main: r.Main}
	if o.Main == "" {
		o.Main = "main"
	}
	if p.Scope != "personal" {
		return needs(o, l, StepScope, "scope "+p.Scope+": never landed")
	}
	commit, pushed, step, why := l.land(p.Path, o.Main)
	o.Steps, o.tip, o.files = l.steps, l.tip, l.files
	if step != "" {
		o.State, o.Step, o.Reason = "needs", step, why
		return o
	}
	o.State, o.Commit, o.Pushed = "landed", commit, pushed
	o.Commits, o.Check = l.count, strings.Join(p.Check, ", ")
	return o
}

// prepare rebases a work branch on main and runs its checks. Nothing moves but the branch.
func prepare(r Run, p Project, d Deps) (tip, step, why string, steps []string) {
	l := &lander{d: d, run: r, check: p.Check, stay: true}
	tip, _, step, why = l.land(p.Path, cmp.Or(r.Main, "main"))
	return tip, step, why, l.steps
}

func needs(o Outcome, l *lander, step, why string) Outcome {
	o.State, o.Step, o.Reason, o.Steps = "needs", step, why, l.steps
	return o
}

// land returns the landed commit, or the step it stopped at and why.
func (l *lander) land(repo, main string) (commit string, pushed bool, step, why string) {
	l.at(StepWorktree)
	cwd := l.run.Cwd
	if st, err := os.Stat(cwd); err != nil || !st.IsDir() {
		return "", false, StepWorktree, "run worktree is gone"
	}
	if l.d.StopOld != nil { // before git touches the worktree
		if err := l.d.StopOld(cwd); err != nil {
			return "", false, StepWorktree, "a check of an earlier landing may still run there: " + err.Error()
		}
	}
	if len(l.check) == 0 && !l.stay {
		return "", false, StepCheck, "no check is declared for " + l.run.Project + " (check in local/projects.yaml)"
	}
	branch, err := l.git(cwd, "rev-parse", "--abbrev-ref", "HEAD")
	if err != nil || branch == "HEAD" {
		return "", false, StepWorktree, "run worktree is not on a branch"
	}
	if l.run.Branch != "" && branch != l.run.Branch {
		return "", false, StepWorktree, "the run's folder is on " + branch + " now, its commits are on " + l.run.Branch
	}
	if why := l.settle(cwd, branch, main); why != "" {
		return "", false, StepWorktree, why
	}
	holder, err := l.holder(repo, main)
	if err != nil {
		return "", false, StepMainDirty, err.Error()
	}
	if holder != "" && holder != cwd && !l.stay {
		// Said before the checks run; asked again before the push.
		own, err := l.git(cwd, "merge-base", main, "HEAD")
		if err != nil {
			return "", false, StepRebase, err.Error()
		}
		if why := l.blocked(holder, main, own, branch); why != "" {
			return "", false, StepMainDirty, why
		}
	}
	remote := l.remote(cwd)
	if l.stay {
		if branch == main {
			return "", false, StepScope, "the work is on " + main + ": move it to a branch first"
		}
		if remote != "" {
			if _, err := l.git(cwd, "rev-parse", "--verify", "-q", "refs/remotes/"+remote+"/"+branch); err == nil {
				return "", false, StepScope, branch + " is already on " + remote + ": a rebase would need a forced push"
			}
		}
	}
	for round := 1; ; round++ {
		again := round < maxRounds && branch != main
		base := main
		if remote != "" {
			l.at(StepFetch)
			l.log("fetch " + remote + " " + main)
			if _, err := l.git(cwd, "fetch", remote, main); err != nil {
				return "", false, StepFetch, err.Error()
			}
			var err error
			if base, err = l.base(cwd, main, remote+"/"+main); err != nil {
				return "", false, StepDiverged, err.Error()
			}
		}
		if branch != main {
			l.at(StepRebase)
			l.log("rebase " + branch + " on " + base)
			if _, err := l.git(cwd, "rebase", base); err != nil {
				files, _ := l.git(cwd, "diff", "--name-only", "--diff-filter=U")
				l.git(cwd, "rebase", "--abort")
				why := "rebase on " + base + " failed"
				if files != "" {
					why = "conflict in " + strings.Join(strings.Fields(files), ", ")
				}
				return "", false, StepRebase, why
			}
		} else if base != main {
			return "", false, StepRebase, base + " has commits " + main + " lacks; the run committed on " + main + ", which is never rebased"
		}
		tip, err := l.git(cwd, "rev-parse", "HEAD")
		if err != nil {
			return "", false, StepRebase, err.Error()
		}
		l.tip = tip
		l.at(StepCheck)
		l.log("check " + short(tip))
		if len(l.check) > 0 {
			if out, err := l.d.Check(l.check, cwd); err != nil {
				return "", false, StepCheck, cmp.Or(strings.TrimSpace(out), err.Error())
			}
		}
		if !l.ancestor(cwd, main, tip) || !l.ancestor(cwd, base, tip) {
			if again {
				l.log(main + " moved")
				continue
			}
			return "", false, StepMerge, fmt.Sprintf("%s got new commits during each of %d tries", main, round)
		}
		if l.stay {
			return tip, false, "", ""
		}
		if remote != "" {
			old, _ := l.git(cwd, "rev-parse", remote+"/"+main)
			l.at(StepPrepush)
			l.log("prepush " + short(tip))
			if l.d.Prepush != nil {
				line := fmt.Sprintf("refs/heads/%s %s refs/heads/%s %s\n", branch, tip, main, old)
				if out, err := l.d.Prepush(cwd, line); err != nil {
					return "", false, StepPrepush, firstLine(out, err.Error())
				}
			}
			if !l.ancestor(cwd, main, tip) && again {
				l.log(main + " moved")
				continue
			}
		}
		if holder != "" && holder != cwd {
			if why := l.blocked(holder, main, main, tip); why != "" {
				return "", false, StepMainDirty, why
			}
		}
		if l.d.Veto != nil {
			if step, why := l.d.Veto(); why != "" {
				return "", false, step, why
			}
		}
		if n, err := l.git(cwd, "rev-list", "--count", base+".."+tip); err == nil {
			l.count, _ = strconv.Atoi(n)
		}
		if remote != "" {
			old, _ := l.git(cwd, "rev-parse", remote+"/"+main)
			l.at(StepPush)
			l.log("push " + remote + " " + short(tip) + ":" + main)
			if _, err := l.git(cwd, "push", "--no-verify", remote, tip+":refs/heads/"+main); err != nil {
				l.git(cwd, "fetch", remote, main)
				now, _ := l.git(cwd, "rev-parse", remote+"/"+main)
				raced := now != old || strings.Contains(err.Error(), "fetch first") || strings.Contains(err.Error(), "non-fast-forward")
				if raced && again {
					l.log(remote + " " + main + " moved")
					continue // fetch, rebase and check once more
				}
				return "", false, StepPush, err.Error()
			}
			pushed = true
		}
		l.at(StepMerge)
		if err := l.advance(repo, holder, cwd, main, tip); err != nil {
			if pushed {
				return "", pushed, StepMerge, "the work is on the remote " + main + ", the local " + main + " did not follow: " + err.Error()
			}
			if again && !l.ancestor(cwd, main, tip) {
				l.log(main + " moved")
				continue
			}
			return "", pushed, StepMerge, err.Error()
		}
		return tip, pushed, "", ""
	}
}

// settle makes sure the run worktree is clean. Executions rows of the run's linked item are a
// leftover of its run record: when nothing else changed, they are committed on the run branch.
// Any other change is a refusal that names the files.
func (l *lander) settle(cwd, branch, main string) string {
	const dirtyWhy = "run worktree has uncommitted changes"
	dirty, err := l.git(cwd, "status", "--porcelain", "--untracked-files=no")
	if err != nil {
		return "git status failed in the run worktree: " + err.Error()
	}
	if dirty == "" {
		return ""
	}
	top, err := l.git(cwd, "rev-parse", "--show-toplevel")
	if err != nil {
		return dirtyWhy
	}
	seen := map[string]bool{}
	var record string
	var blocking []string
	for _, args := range [][]string{{"diff", "--name-only", "--no-renames", "-z", "HEAD"}, {"diff", "--cached", "--name-only", "--no-renames", "-z"}} {
		out, err := l.git(top, args...)
		if err != nil {
			return dirtyWhy
		}
		for _, f := range strings.Split(out, "\x00") {
			if f == "" || seen[f] {
				continue
			}
			seen[f] = true
			if branch != main && l.onlyRecord(top, f) {
				record = f
			} else {
				blocking = append(blocking, f)
			}
		}
	}
	if len(blocking) > 0 {
		sort.Strings(blocking)
		return dirtyWhy + ": " + nameFiles(blocking)
	}
	if record == "" {
		return dirtyWhy
	}
	l.log("commit run record " + record)
	if err := l.commitRecord(top, record); err != nil {
		return "run record in " + record + " not committed: " + err.Error()
	}
	return ""
}

// onlyRecord reports whether file is the doc of the run's linked item and differs from HEAD,
// in the index and on disk, by its Executions rows alone.
func (l *lander) onlyRecord(top, file string) bool {
	if !l.isDoc(file) {
		return false
	}
	// A summary line is a mode change, a new file or a deleted one.
	if sum, err := l.git(top, "diff", "--summary", "HEAD", "--", file); err != nil || sum != "" {
		return false
	}
	head, err := l.git(top, "show", "HEAD:"+file)
	if err != nil {
		return false
	}
	index, err := l.git(top, "show", ":"+file)
	if err != nil {
		return false
	}
	disk, err := os.ReadFile(filepath.Join(top, file))
	if err != nil {
		return false
	}
	want := withoutExecutions(head)
	return withoutExecutions(index) == want && withoutExecutions(string(disk)) == want
}

// withoutExecutions is a Logics doc without its Executions heading, table rows and the blank
// lines around them (crow_lib.without_executions).
func withoutExecutions(doc string) string {
	var out []string
	inside := false
	for _, line := range strings.Split(doc, "\n") {
		line = strings.TrimRight(line, " \t\r")
		if strings.HasPrefix(line, "# ") {
			inside = line == "# Executions"
			if inside {
				continue
			}
		}
		if inside && (line == "" || strings.HasPrefix(line, "|")) {
			continue
		}
		out = append(out, line)
	}
	return strings.TrimSpace(strings.Join(out, "\n"))
}

// itemID is the short id of a Logics ref: item_509 for item_509_land_works.
func itemID(ref string) string {
	ref = strings.TrimSuffix(filepath.Base(ref), ".md")
	if p := strings.SplitN(ref, "_", 3); len(p) == 3 {
		return p[0] + "_" + p[1]
	}
	return ref
}

// holder is the worktree that has main checked out, empty when none has.
func (l *lander) holder(repo, main string) (string, error) {
	out, err := l.git(repo, "worktree", "list", "--porcelain")
	if err != nil {
		return "", err
	}
	var path string
	for _, line := range strings.Split(out, "\n") {
		if p, ok := strings.CutPrefix(line, "worktree "); ok {
			path = p
		}
		if line == "branch refs/heads/"+main {
			return path, nil
		}
	}
	return "", nil
}

// remote is origin, else the only remote, else empty (a local-only repo lands on main alone).
func (l *lander) remote(cwd string) string {
	out, err := l.git(cwd, "remote")
	if err != nil {
		return ""
	}
	rs := strings.Fields(out)
	for _, r := range rs {
		if r == "origin" {
			return r
		}
	}
	if len(rs) == 1 {
		return rs[0]
	}
	return ""
}

// base is the newer of the local and remote main. Diverged mains stop the landing.
func (l *lander) base(cwd, main, remoteMain string) (string, error) {
	if _, err := l.git(cwd, "rev-parse", "--verify", "-q", remoteMain); err != nil {
		return main, nil // the remote has no main yet
	}
	switch {
	case l.ancestor(cwd, main, remoteMain):
		return remoteMain, nil
	case l.ancestor(cwd, remoteMain, main):
		return main, nil
	}
	return "", fmt.Errorf("%s and %s diverged", main, remoteMain)
}

func (l *lander) ancestor(cwd, a, b string) bool {
	_, err := l.git(cwd, "merge-base", "--is-ancestor", a, b)
	return err == nil
}

// advance moves the local main to tip by fast-forward: in the worktree that has it checked
// out, else with a compare-and-swap ref update.
func (l *lander) advance(repo, holder, cwd, main, tip string) error {
	switch {
	case holder == cwd:
		return nil // the run committed on main itself
	case holder != "":
		l.log("merge --ff-only in " + holder)
		// Uncommitted files stay where they are: no autostash, and an ignored file is never overwritten.
		_, err := l.git(holder, "-c", "merge.autoStash=false", "merge", "--ff-only", "--no-overwrite-ignore", tip)
		return err
	}
	old, err := l.git(repo, "rev-parse", "refs/heads/"+main)
	if err != nil {
		return err
	}
	l.log("update-ref " + main)
	_, err = l.git(repo, "update-ref", "refs/heads/"+main, tip, old)
	return err
}

// FinishedRows reads the finished rows of a crow-runs dispatch section.
func FinishedRows(dispatch map[string]any) []Run {
	rows, _ := dispatch["finished"].([]any)
	var out []Run
	for _, x := range rows {
		f, _ := x.(map[string]any)
		if f == nil {
			continue
		}
		r := Run{RunID: str(f, "run_id"), Project: str(f, "project"), Label: str(f, "label"), Status: str(f, "status"), Cwd: str(f, "cwd"), Ref: str(f, "logics_ref"), Ended: str(f, "ended_at")}
		if a, _ := f["land_auto"].(map[string]any); a != nil {
			r.Auto, _ = a["ok"].(bool)
			r.AutoWhy = str(a, "why")
		}
		r.Dismissed, _ = f["dismissed"].(bool)
		if s, _ := f["shipping"].(map[string]any); s != nil {
			r.Branch, r.Main = str(s, "branch"), str(s, "main")
			r.Cwd = cmp.Or(str(s, "cwd"), r.Cwd) // the worktree of its commits, when it started elsewhere
			r.Unclear = str(s, "unclear")
			u, _ := s["unpushed"].(float64)
			l, _ := s["unlanded"].(float64)
			r.Unpushed, r.Unlanded = int(u), int(l)
		}
		if r.RunID != "" {
			out = append(out, r)
		}
	}
	return out
}

func str(m map[string]any, k string) string {
	s, _ := m[k].(string)
	return s
}
