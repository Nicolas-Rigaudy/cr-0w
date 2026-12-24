package land

// The land stage (item_529): what happens between a finished run and main. Each branch on its way
// is one Item in land-stage.json. Core moves it forward once per tick: a review run, at most one
// repair run (a blocking review, a rebase conflict or a red check), then Land for a personal
// project. A work project stops at an MR draft in the Inbox, and only the owner's answer in Nest
// pushes its branch. Agents run for the review and the repair alone.

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

// States of an Item.
const (
	stReview    = "review"    // waits for a slot to be reviewed
	stReviewing = "reviewing" // the review run goes
	stRepair    = "repair"    // waits for a slot to be repaired
	stRepairing = "repairing" // the repair run goes
	stLand      = "land"      // reviewed: rebase, checks, then main or the MR draft
	stDrafted   = "drafted"   // the MR draft is in the Inbox
)

// manualID starts the id of a branch given to `crow land`, which has no run.
const manualID = "branch:"

// lostAfter is how long a review or repair run may stay without a finished row.
const lostAfter = 24 * time.Hour

// maxReviews caps the reviews of one entry: a branch that keeps moving under them needs the owner.
const maxReviews = 3

// maxRefused caps the starts in a row that failed for a cause nobody named.
const maxRefused = 5

// What a Dispatch error says about the next try. Any other error is tried maxRefused times.
var (
	ErrWait    = errors.New("no room now")        // room or quota: tried again at every tick
	ErrRefused = errors.New("the run is refused") // the same start is always refused
)

// errGone is a save of an item that left the stage meanwhile (`crow land drop`).
var errGone = errors.New("no longer in the land stage")

// Finding is one point of a review.
type Finding struct {
	Severity string `json:"severity"` // blocking, suggestion, nit or question
	Title    string `json:"title"`
	Path     string `json:"path,omitempty"`
	Line     int    `json:"line,omitempty"`
	Body     string `json:"body,omitempty"`
}

// Verdict is the final message of a review run. MR is filled for a work project.
type Verdict struct {
	Verdict  string    `json:"verdict"` // pass or block
	Summary  string    `json:"summary"`
	Findings []Finding `json:"findings"`
	MR       struct {
		Title       string `json:"title"`
		Description string `json:"description"`
	} `json:"mr"`
}

// Item is one branch on its way through the stage.
type Item struct {
	ID       string  `json:"id"` // the run id, or manualID + project + branch
	Project  string  `json:"project"`
	Branch   string  `json:"branch"`
	Main     string  `json:"main"`
	Cwd      string  `json:"cwd"`
	Ref      string  `json:"ref,omitempty"`
	State    string  `json:"state"`
	Since    string  `json:"since"`             // when it entered the state
	Label    string  `json:"label,omitempty"`   // dispatch label of the run it waits for
	Head     string  `json:"head,omitempty"`    // branch tip when that run started
	Reviews  int     `json:"reviews,omitempty"` // review runs started
	Cleared  string  `json:"cleared,omitempty"` // branch tip that the review or the repair ended on
	Refused  int     `json:"refused,omitempty"` // failed starts in a row, waits left out
	Repaired bool    `json:"repaired,omitempty"`
	Taken    bool    `json:"taken,omitempty"`     // the owner tapped Land on an automatic item
	PushWait string  `json:"push_wait,omitempty"` // why it waits for a push of main (pushwait.go)
	Step     string  `json:"step,omitempty"`      // what the repair is for
	Cause    string  `json:"cause,omitempty"`     // its detail, given to the repair run
	Review   Verdict `json:"review"`
	Ask      string  `json:"ask,omitempty"`
	Tap      string  `json:"tap,omitempty"`  // when the owner tapped Land (taps.go)
	Tip      string  `json:"tip,omitempty"`  // the commit the MR draft is about
	Auto     bool    `json:"auto,omitempty"` // it lands by itself, without a flag (auto.go)

	WaitUntil string `json:"wait_until,omitempty"` // when it stops waiting for a clean main checkout (wait.go)
	WaitFor   string `json:"wait_for,omitempty"`   // the files it waits for
}

// Manual reports whether the branch was given to `crow land`: the project's flag does not hold it.
func (w Item) Manual() bool { return strings.HasPrefix(w.ID, manualID) }

func (w Item) run() Run {
	return Run{RunID: w.ID, Project: w.Project, Status: "done", Cwd: w.Cwd, Ref: w.Ref, Branch: w.Branch, Main: w.Main}
}

// Draft is an Inbox ask of the stage.
type Draft struct {
	Project, Title, Summary, Question, Doc string
	Options                                [][2]string // label, why
	Recommend                              int
}

// Reply is where a Draft stands. Pick is the first picked option (1-based). Nest is true when the
// owner answered on the Nest surface: a command line answer can come from an agent.
type Reply struct {
	Open bool
	Pick int
	Nest bool
}

// StageDeps are the outside calls of the stage, replaced in tests.
type StageDeps struct {
	Dispatch func(project, label, kind, prompt, cwd string) error // starts or queues a background run
	Final    func(runID string) (string, error)                   // the final message of a finished run
	Slots    func() (busy, max int, err error)
	Post     func(Draft) (string, error)
	Reply    func(ask string) (Reply, error)
	Hook     func(cmds []string, cwd string) (string, error)
	Home     string // CROW_HOME: the owner prefs and review ledgers named in the prompts
	Docs     string // folder of the MR drafts, empty: next to the stage file
}

type stageFile struct {
	Items []Item `json:"work"`
}

// updateStage changes the stage file under its lock: `crow land` writes it from another process.
func (s Store) updateStage(change func([]Item) ([]Item, error)) error {
	if err := os.MkdirAll(filepath.Dir(s.Stage), 0o755); err != nil {
		return err
	}
	lk, err := os.OpenFile(strings.TrimSuffix(s.Stage, ".json")+".lock", os.O_CREATE|os.O_WRONLY, 0o644)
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
	all, err := s.Works()
	if err != nil {
		return err
	}
	if all, err = change(all); err != nil {
		return err
	}
	b, err := json.MarshalIndent(stageFile{all}, "", " ")
	if err != nil {
		return err
	}
	tmp := s.Stage + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.Stage)
}

// Works lists the branches in the stage, oldest first.
func (s Store) Works() ([]Item, error) {
	b, err := os.ReadFile(s.Stage)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var f stageFile
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, fmt.Errorf("%s: %w", s.Stage, err)
	}
	return f.Items, nil
}

// enter adds w to the stage.
func (s Store) enter(w Item) error {
	return s.updateStage(func(all []Item) ([]Item, error) { return append(all, w), nil })
}

// save updates w, errGone when it left the stage.
func (s Store) save(w Item) error {
	return s.updateStage(func(all []Item) ([]Item, error) {
		for i := range all {
			if all[i].ID == w.ID {
				if t := all[i].Tap; t != "" && w.Tap == "" { // the owner tapped Land meanwhile
					if all[i].State == stTapped {
						return nil, errGone
					}
					w.Tap, w.Auto, w.Taken = t, false, all[i].Taken
				}
				all[i] = w
				return all, nil
			}
		}
		return nil, errGone
	})
}

// Drop takes a branch given to `crow land` out of the stage. A finished run enters by the flag, so it
// leaves by the flag or a dismissal.
func (s Store) Drop(project, branch string) (Item, error) {
	var gone Item
	return gone, s.updateStage(func(all []Item) ([]Item, error) {
		i := slices.IndexFunc(all, func(w Item) bool { return w.Project == project && w.Branch == branch })
		if i < 0 {
			return nil, fmt.Errorf("%s of %s is not in the land stage", branch, project)
		}
		if gone = all[i]; !gone.Manual() {
			return nil, fmt.Errorf("%s came from run %s: dismiss the run, or hold the project with crow land off %s", branch, short(gone.ID), project)
		}
		return slices.Delete(all, i, i+1), nil
	})
}

func (s Store) drop(id string) error {
	return s.updateStage(func(all []Item) ([]Item, error) {
		return slices.DeleteFunc(all, func(w Item) bool { return w.ID == id }), nil
	})
}

// Add puts a branch in the stage by hand (`crow land <branch>`). It needs a worktree that has the
// branch checked out: the review reads it there and the repair commits there. The project's land
// flag does not matter, the command is the go.
func (s Store) Add(p Project, branch string, now time.Time) (Item, error) {
	const main = "main"
	if p.Scope != "personal" && p.Scope != "work" {
		return Item{}, fmt.Errorf("project %s has no scope: set it in local/projects.yaml", p.Name)
	}
	if branch == main {
		return Item{}, errors.New(main + " is where branches land")
	}
	if _, err := Git(p.Path, "rev-parse", "--verify", "-q", "refs/heads/"+branch); err != nil {
		return Item{}, fmt.Errorf("no branch %s in %s", branch, p.Path)
	}
	if _, err := Git(p.Path, "merge-base", "--is-ancestor", branch, main); err == nil {
		return Item{}, fmt.Errorf("%s has nothing that %s lacks", branch, main)
	}
	cwd, err := (&lander{}).holder(p.Path, branch)
	if err != nil {
		return Item{}, err
	}
	if cwd == "" {
		return Item{}, fmt.Errorf("%s has no worktree: git worktree add %s.wt/%s %s", branch, p.Path, slug(branch), branch)
	}
	if !inWorktrees(p.Path, cwd) {
		return Item{}, fmt.Errorf("%s is checked out in %s: runs only start in a worktree under %s.wt/", branch, cwd, p.Path)
	}
	w := Item{ID: manualID + p.Name + ":" + branch, Project: p.Name, Branch: branch, Main: main, Cwd: cwd,
		State: stReview, Since: now.UTC().Format(time.RFC3339)}
	return w, s.updateStage(func(all []Item) ([]Item, error) {
		for _, x := range all {
			if x.Project == w.Project && x.Branch == w.Branch {
				return nil, fmt.Errorf("%s is already in the land stage (%s)", branch, x.State)
			}
		}
		return append(all, w), nil
	})
}

// inWorktrees reports whether cwd is a folder crow-runs takes as --cwd: under <repo>.wt/.
func inWorktrees(repo, cwd string) bool {
	root, err := filepath.EvalSymlinks(repo)
	if err != nil {
		return false
	}
	dir, err := filepath.EvalSymlinks(cwd)
	if err != nil || !strings.HasPrefix(dir, root+".wt/") {
		return false
	}
	st, err := os.Stat(dir)
	return err == nil && st.IsDir()
}

var notSlug = regexp.MustCompile(`[^a-z0-9]+`)

func slug(s string) string {
	return strings.Trim(notSlug.ReplaceAllString(strings.ToLower(s), "-"), "-")
}

type stage struct {
	st       Store
	d        Deps
	projects map[string]Project
	runs     []Run
	outcomes map[string]Outcome
	rep      *Report
}

// Tick takes in every finished autopilot run of a project with landing on (status done, commits off
// main or off origin, never dismissed, never tried before) and every run that lands by itself (auto.go), and moves each branch of the stage as
// far as it goes now. A failed step of one branch is a note and never stops the others.
func Tick(st Store, d Deps) (Report, error) {
	var rep Report
	if d.Now == nil {
		d.Now = time.Now
	}
	flags, err := st.Switches()
	if err != nil {
		return rep, err
	}
	on, err := st.On()
	if err != nil {
		return rep, err
	}
	works, err := st.Works()
	if err != nil {
		return rep, err
	}
	projects, err := d.Projects()
	if errors.Is(err, ErrLoading) && len(on)+len(works) == 0 {
		return rep, nil // a core that just started
	}
	if err != nil {
		return rep, fmt.Errorf("projects: %w", err)
	}
	if len(on)+len(works) == 0 && !slices.ContainsFunc(projects, func(p Project) bool { return p.auto(flags) }) {
		_, err := st.syncAuto(projects, nil, flags, d.Now())
		return rep, err
	}
	s := &stage{st: st, d: d, projects: map[string]Project{}, rep: &rep}
	for _, p := range projects {
		s.projects[p.Name] = p
	}
	if s.runs, err = d.Finished(); err != nil {
		return rep, fmt.Errorf("finished: %w", err)
	}
	if s.outcomes, err = st.Outcomes(); err != nil {
		return rep, err
	}
	auto, err := st.syncAuto(projects, s.runs, flags, d.Now())
	if err != nil {
		return rep, err
	}
	v := autoView{flags, auto, s.runs, s.outcomes}
	for _, r := range s.runs {
		p := s.projects[r.Project]
		legacy := p.flagged(flags) && s.takes(r, works)
		if !legacy && (v.holds(r, p) != "" || inStage(works, r)) {
			continue
		}
		w := Item{ID: r.RunID, Project: r.Project, Branch: r.Branch, Main: cmp.Or(r.Main, "main"), Cwd: r.Cwd, Ref: r.Ref,
			State: stReview, Since: s.now(), Auto: !legacy}
		if err := st.enter(w); err != nil {
			return rep, err
		}
		works = append(works, w)
	}
	for _, w := range works {
		if err := s.advance(w); err != nil && !errors.Is(err, errGone) {
			rep.Notes = append(rep.Notes, fmt.Sprintf("land %s: %s waits at %s: %v", w.Project, w.Branch, w.State, err))
		}
	}
	return rep, nil
}

func (s *stage) now() string { return s.d.Now().UTC().Format(time.RFC3339) }

// takes reports whether the finished run r enters the stage.
func (s *stage) takes(r Run, works []Item) bool {
	scope := s.projects[r.Project].Scope
	if scope != "personal" && scope != "work" || !strings.HasPrefix(r.Label, Label) || r.Status != "done" || r.Dismissed || r.Unclear != "" {
		return false
	}
	if r.Unlanded == 0 && (r.Unpushed == 0 || scope == "work") {
		return false
	}
	if _, tried := s.outcomes[r.RunID]; tried {
		return false
	}
	return !inStage(works, r)
}

func inStage(works []Item, r Run) bool {
	return slices.ContainsFunc(works, func(w Item) bool {
		return w.ID == r.RunID || w.Project == r.Project && w.Branch == r.Branch
	})
}

// advance moves w until it waits for a run, a slot, a landing or the owner, or leaves the stage.
func (s *stage) advance(w Item) error {
	works, err := s.st.Works() // again: a tap or a drop may have come since the tick started
	if err != nil {
		return err
	}
	i := slices.IndexFunc(works, func(x Item) bool { return x.ID == w.ID })
	if i < 0 {
		return errGone
	}
	w = works[i]
	p, known := s.projects[w.Project]
	if !known {
		return errors.New("its project is not in the registry")
	}
	if !w.Manual() {
		// The owner landed it with the button, or dismissed the run.
		gone := s.outcomes[w.ID].State == "landed" ||
			slices.ContainsFunc(s.runs, func(r Run) bool { return r.RunID == w.ID && r.Dismissed })
		if gone {
			return s.st.drop(w.ID)
		}
	}
	if w.Auto {
		why, err := s.autoHeld(w)
		if err != nil {
			return err
		}
		if why != "" {
			s.rep.Notes = append(s.rep.Notes, fmt.Sprintf("land %s: %s left the stage: %s", w.Project, w.Branch, why))
			return s.st.drop(w.ID)
		}
	}
	for {
		next, err := s.step(&w, p)
		if err != nil || !next {
			return err
		}
	}
}

// may reports whether w can start a run or a landing now. It reads the files again: `crow land off`
// and `crow land drop` come from another process, also in the middle of a tick.
func (s *stage) may(w Item) (bool, error) {
	if w.Auto {
		why, err := s.autoHeld(w)
		return why == "" && err == nil, err
	}
	if !w.Manual() && w.Tap == "" {
		flags, err := s.st.Switches()
		return s.projects[w.Project].flagged(flags), err
	}
	works, err := s.st.Works()
	return slices.ContainsFunc(works, func(x Item) bool { return x.ID == w.ID }), err
}

// step does the work of one state. next: w moved on, go on with its new state.
func (s *stage) step(w *Item, p Project) (next bool, err error) {
	switch w.State {
	case stReview:
		if s.onMain(*w) {
			return false, s.st.drop(w.ID)
		}
		if w.Auto {
			if step, why := s.autoStop(*w); why != "" {
				if waits, err := s.waitPush(w, step, why); waits || err != nil {
					return false, err
				}
				return false, s.end(*w, "needs", step, why)
			}
			w.PushWait = ""
		}
		if w.Reviews >= maxReviews {
			return false, s.end(*w, "needs", StepReview, fmt.Sprintf("the branch changed again after %d reviews", w.Reviews))
		}
		return s.start(w, stReviewing, "review", reviewKind(p.Path, w.Ref), reviewPrompt(s.d.Stage.Home, *w, p, s.against(*w)))
	case stReviewing:
		r, ok, err := s.finished(*w, StepReview)
		if err != nil || !ok {
			return false, err
		}
		if s.changed(*w, w.Head) { // commits came in under the review: read them too
			return true, s.move(w, stReview)
		}
		text, err := s.d.Stage.Final(r.RunID)
		if err != nil {
			return false, err // not readable now: tried again next tick
		}
		v, err := ParseVerdict(text)
		if err != nil {
			return false, s.end(*w, "needs", StepReview, "review run "+short(r.RunID)+" gave no usable verdict: "+err.Error())
		}
		w.Review, w.Cleared = v, w.Head
		if v.blocks() {
			if w.Repaired { // reviewed again after its one repair
				return false, s.end(*w, "needs", StepReview, "blocked again after the repair. "+findingLines(v.Findings, v.Summary))
			}
			w.Step, w.Cause = StepReview, findingLines(v.Findings, v.Summary)
			return true, s.move(w, stRepair)
		}
		return true, s.move(w, stLand)
	case stRepair:
		// The claim keeps the owner's Land tap out until the state says repairing.
		if !TryStart(w.Project, w.ID) {
			return false, nil
		}
		defer Finish(w.Project)
		w.Repaired = true // before the start: a second repair never runs
		return s.start(w, stRepairing, "repair", "build", repairPrompt(s.d.Stage.Home, *w))
	case stRepairing:
		_, ok, err := s.finished(*w, StepRepair)
		if err != nil || !ok {
			return false, err
		}
		if !s.changed(*w, w.Head) {
			return false, s.end(*w, "needs", w.Step, "the repair run changed nothing. "+w.Cause)
		}
		if w.Cleared, err = Git(w.Cwd, "rev-parse", "HEAD"); err != nil {
			return false, s.end(*w, "needs", StepWorktree, "run worktree is gone")
		}
		if w.Tap != "" {
			return false, s.move(w, stTapped)
		}
		return true, s.move(w, stLand)
	case stTapped: // Server.DrainTaps lands it
		return false, nil
	case stLand:
		if w.Tap != "" {
			return false, s.move(w, stTapped)
		}
		if ok, err := s.may(*w); err != nil || !ok {
			return false, err
		}
		if s.changed(*w, w.Cleared) { // commits came in while it waited to land
			return true, s.move(w, stReview)
		}
		return s.land(w, p)
	case stDrafted:
		return false, s.answered(*w, p)
	}
	return false, fmt.Errorf("unknown state %q", w.State)
}

func (s *stage) move(w *Item, state string) error {
	w.State, w.Since = state, s.now()
	w.WaitUntil, w.WaitFor = "", ""
	return s.st.save(*w)
}

// end takes w out of the stage with its outcome.
func (s *stage) end(w Item, state, step, why string) error {
	if err := s.st.save(w); err != nil { // tapped or dropped meanwhile
		return err
	}
	return s.record(w, Outcome{State: state, Step: step, Reason: why})
}

// record logs the outcome of w, then drops w: a core stopped in between finds the outcome.
func (s *stage) record(w Item, o Outcome) error {
	o.TS, o.RunID, o.Project, o.Branch, o.Main, o.Auto = s.now(), w.ID, w.Project, w.Branch, w.Main, w.Auto
	if err := s.st.Record(o); err != nil {
		return err
	}
	s.rep.Outcomes = append(s.rep.Outcomes, o)
	if o.State == "drafted" {
		return nil // stays for the owner's answer
	}
	return s.st.drop(w.ID)
}

// start starts a run for w and moves it to state. The state is saved first: a start that is not on
// the record would be done twice.
func (s *stage) start(w *Item, state, what, kind, prompt string) (bool, error) {
	if ok, err := s.may(*w); err != nil || !ok {
		return false, err
	}
	busy, max, err := s.d.Stage.Slots()
	if err != nil || busy >= max {
		return false, err
	}
	head, err := Git(w.Cwd, "rev-parse", "HEAD")
	if err != nil {
		return false, s.end(*w, "needs", StepWorktree, "run worktree is gone")
	}
	before := *w
	// The time makes each label unique: the finished row is found by it, also after a wait in the
	// launch queue or a resume, which both change the run id.
	w.Label = fmt.Sprintf("land-%s-%s-%s", what, slug(w.Branch), strconv.FormatInt(s.d.Now().UnixMilli(), 36))
	w.Head = head
	if state == stReviewing {
		w.Reviews++
	}
	if err := s.move(w, state); err != nil {
		return false, err
	}
	if err := s.d.Stage.Dispatch(w.Project, w.Label, kind, prompt, w.Cwd); err != nil {
		*w = before
		if !errors.Is(err, ErrWait) && !errors.Is(err, ErrHeld) {
			w.Refused++
		}
		if errors.Is(err, ErrRefused) || w.Refused >= maxRefused {
			return false, s.end(*w, "needs", what, "the "+what+" run did not start: "+err.Error())
		}
		return false, errors.Join(err, s.st.save(*w))
	}
	w.Refused = 0 // saved with the next move
	s.rep.Notes = append(s.rep.Notes, fmt.Sprintf("land %s: %s of %s started", w.Project, what, w.Branch))
	if s.runs, err = s.d.Finished(); err != nil {
		return false, err
	}
	return true, nil
}

// finished finds the run w waits for. A limit cut is resumed by crow-supervise under the same
// label, so it waits. Any other end but done takes w out of the stage.
func (s *stage) finished(w Item, step string) (Run, bool, error) {
	for _, r := range s.runs { // newest first
		if r.Label != w.Label || r.Project != w.Project {
			continue
		}
		switch r.Status {
		case "done":
			return r, true, nil
		case "limit", "lost":
		default:
			return Run{}, false, s.end(w, "needs", step, fmt.Sprintf("%s run %s ended %s", step, short(r.RunID), r.Status))
		}
		break
	}
	if since, err := time.Parse(time.RFC3339, w.Since); err == nil && s.d.Now().Sub(since) > lostAfter {
		return Run{}, false, s.end(w, "needs", step, fmt.Sprintf("the %s run %s has not finished after %s", step, w.Label, lostAfter))
	}
	return Run{}, false, nil
}

// changed reports whether the branch holds other files than at the commit tip. Logics docs do not
// count: a run record is committed after the run (item_509).
func (s *stage) changed(w Item, tip string) bool {
	_, err := Git(w.Cwd, "diff", "--quiet", tip, "HEAD", "--", ".", ":(exclude,top)logics")
	return err != nil
}

// onMain reports whether main already has every commit of w.
func (s *stage) onMain(w Item) bool {
	_, err := Git(w.Cwd, "merge-base", "--is-ancestor", "HEAD", "refs/heads/"+w.Main)
	if err != nil {
		return false
	}
	remote := (&lander{}).remote(w.Cwd)
	if remote == "" {
		return true
	}
	_, err = Git(w.Cwd, "merge-base", "--is-ancestor", "HEAD", "refs/remotes/"+remote+"/"+w.Main)
	return err == nil
}

// land rebases and checks w, then lands it (personal) or drafts its MR (work). A conflict or a red
// check goes to the repair run when w had none yet.
func (s *stage) land(w *Item, p Project) (bool, error) {
	if tap, waits, err := s.st.NextTap(w.Project); err != nil || waits && tap.WaitUntil == "" { // the owner's taps go first
		return false, err
	}
	if !TryStart(w.Project, w.ID) { // another branch of the project lands now, or a restart waits
		if Held() {
			s.rep.Held = append(s.rep.Held, fmt.Sprintf("run %s (%s)", w.ID, w.Project))
		}
		return false, nil
	}
	next, landed, err := func() (bool, *Outcome, error) {
		defer Finish(w.Project)               // recorded first: a waiting core restart goes on once no landing runs
		if err := s.st.save(*w); err != nil { // tapped or dropped before the claim
			return false, nil, err
		}
		var o Outcome
		if w.Auto {
			if step, why := s.autoStop(*w); why != "" {
				if waits, err := s.waitPush(w, step, why); waits || err != nil {
					return false, nil, err
				}
				return false, nil, s.end(*w, "needs", step, why)
			}
			w.PushWait = ""
			d := s.d
			d.Veto = s.veto(*w)
			if o = Land(w.run(), p, d); o.Step == StepScope {
				if why, err := s.autoHeld(*w); err == nil && why != "" { // kept or switched off meanwhile: no stop to show
					return false, nil, s.st.drop(w.ID)
				}
			}
			if waits, err := s.waitPush(w, o.Step, o.Reason); waits || err != nil {
				return false, nil, err
			}
		} else if p.Scope == "personal" {
			o = Land(w.run(), p, s.d)
		} else {
			tip, step, why, steps := prepare(w.run(), p, s.d)
			if step == "" {
				w.Tip = tip
				if err := s.draft(w, p, steps); err != nil { // not retried: every try runs the checks again
					return false, nil, s.end(*w, "needs", StepDraft, "no MR draft: "+err.Error())
				}
				return false, nil, nil
			}
			o = Outcome{State: "needs", Step: step, Reason: why, Steps: steps}
		}
		first := w.WaitUntil == ""
		if waits, err := s.st.waitDirty(w, o, s.d.Now()); err != nil || waits {
			if waits && first && err == nil {
				s.rep.Notes = append(s.rep.Notes, fmt.Sprintf("land %s: %s waits %s", w.Project, w.Branch, w.WaitWords()))
			}
			return false, nil, err
		}
		if w.repairable(o, p) {
			w.Step, w.Cause = o.Step, o.Reason
			return true, nil, s.move(w, stRepair)
		}
		if err := s.record(*w, o); err != nil || o.State != "landed" {
			return false, nil, err
		}
		return false, &o, nil
	}()
	if landed != nil {
		if note := RunHook(p, *landed, s.d); note != "" {
			s.rep.Notes = append(s.rep.Notes, note)
		}
	}
	return next, err
}

var hookMu sync.Mutex // one hook at a time: the tick and the owner's tap both run them

// RunHook runs the project's land hook in its main checkout after a landing and returns the line to
// log, empty when there is nothing to run. It runs outside the landing: a hook may restart core,
// which waits for landings. Main has moved already, so a red hook is a note.
func RunHook(p Project, o Outcome, d Deps) string {
	if o.State != "landed" || len(p.Hook) == 0 || d.Stage.Hook == nil {
		return ""
	}
	hookMu.Lock()
	defer hookMu.Unlock()
	if _, err := Git(p.Path, "merge-base", "--is-ancestor", o.Commit, "HEAD"); err != nil {
		return fmt.Sprintf("land %s: hook not run: %s does not have %s checked out", p.Name, p.Path, short(o.Commit))
	}
	if out, err := d.Stage.Hook(p.Hook, p.Path); err != nil {
		return fmt.Sprintf("land %s: hook after %s failed: %s", p.Name, short(o.Commit), cmp.Or(out, err.Error()))
	}
	return fmt.Sprintf("land %s: hook ran after %s", p.Name, short(o.Commit))
}

// draft writes the MR draft of a work branch and posts it to the Inbox. Nothing is pushed.
func (s *stage) draft(w *Item, p Project, steps []string) error {
	dir := cmp.Or(s.d.Stage.Docs, filepath.Join(filepath.Dir(s.st.Stage), "mr-drafts"))
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	doc := filepath.Join(dir, fmt.Sprintf("%s MR draft %s %s.md", s.d.Now().Format("2006-01-02"), w.Project, slug(w.Branch)))
	commits, err := Git(w.Cwd, "log", "--format=- `%h` %s", s.base(*w)+".."+w.Tip)
	if err != nil {
		return err
	}
	checks := "No check is declared for this project. No test ran."
	if len(p.Check) > 0 {
		checks = "Green after the rebase: `" + strings.Join(p.Check, "`, `") + "`"
	}
	if err := os.WriteFile(doc, []byte(draftDoc(*w, commits, checks)), 0o644); err != nil {
		return err
	}
	title := []rune("Push " + w.Branch + "?")
	if len(title) > 80 { // mission.AskTitleMax
		title = append(title[:78], '…', '?')
	}
	id, err := s.d.Stage.Post(Draft{
		Project: w.Project, Title: string(title), Doc: doc, Recommend: 1,
		Summary: fmt.Sprintf("%s: %s\n\nReview: %s %s\nThe attached draft holds the MR title, the description and the review report. Nothing is pushed.",
			w.Project, w.Review.MR.Title, w.Review.Summary, repairedText(*w)),
		Question: fmt.Sprintf("Push %s (%s) to the remote?", w.Branch, short(w.Tip)),
		Options: [][2]string{
			{"Push the branch", "Core pushes this exact commit. Open MR in Desk then opens the draft MR."},
			{"Keep it local", "The branch stays as it is. The Push button in Desk still works later."},
		},
	})
	if err != nil {
		return err
	}
	w.Ask = id
	if err := s.move(w, stDrafted); err != nil {
		return err
	}
	return s.record(*w, Outcome{State: "drafted", Step: StepDraft, Reason: "MR draft in the Inbox: " + doc, Commit: w.Tip, Steps: steps})
}

// base is the main the branch was rebased on: the remote one when there is one.
func (s *stage) base(w Item) string {
	if remote := (&lander{}).remote(w.Cwd); remote != "" {
		if _, err := Git(w.Cwd, "rev-parse", "--verify", "-q", "refs/remotes/"+remote+"/"+w.Main); err == nil {
			return remote + "/" + w.Main
		}
	}
	return w.Main
}

// against is what the review compares the branch with. Commits made on main itself are read
// against the remote main, which lacks them.
func (s *stage) against(w Item) string {
	if w.Branch == w.Main {
		return s.base(w)
	}
	return w.Main
}

// answered pushes a drafted branch once the owner picked the push in Nest. Every other answer
// leaves the branch local.
func (s *stage) answered(w Item, p Project) error {
	r, err := s.d.Stage.Reply(w.Ask)
	if err != nil || r.Open {
		return err
	}
	if r.Pick != 1 {
		return s.st.drop(w.ID)
	}
	if !r.Nest {
		return s.end(w, "needs", StepDraft, "the push was not answered in Nest: push it from Desk")
	}
	if !TryStart(w.Project, w.ID) {
		return nil
	}
	defer Finish(w.Project)
	remote := (&lander{}).remote(w.Cwd)
	if remote == "" {
		return s.end(w, "needs", StepDraft, "the repo has no remote")
	}
	if tip, err := Git(p.Path, "rev-parse", "refs/heads/"+w.Branch); err != nil || tip != w.Tip {
		return s.end(w, "needs", StepDraft, w.Branch+" moved since the draft: run crow land "+w.Branch+" again")
	}
	if s.d.Prepush != nil {
		line := fmt.Sprintf("refs/heads/%s %s refs/heads/%s %s\n", w.Branch, w.Tip, w.Branch, strings.Repeat("0", len(w.Tip)))
		if out, err := s.d.Prepush(w.Cwd, line); err != nil {
			return s.end(w, "needs", StepPrepush, firstLine(out, err.Error()))
		}
	}
	l := &lander{d: s.d}
	if _, err := l.git(w.Cwd, "push", remote, w.Tip+":refs/heads/"+w.Branch); err != nil {
		return s.end(w, "needs", StepPush, err.Error())
	}
	return s.record(w, Outcome{State: "pushed", Step: StepDraft, Reason: "on " + remote + ", open the MR from Desk", Commit: w.Tip, Pushed: true})
}

func (v Verdict) blocks() bool {
	return v.Verdict == "block" || slices.ContainsFunc(v.Findings, func(f Finding) bool { return f.Severity == "blocking" })
}

// ParseVerdict reads the JSON object of a review's final message. A message without a clear verdict
// is an error: it must never read as a pass.
func ParseVerdict(text string) (Verdict, error) {
	var v Verdict
	a, b := strings.IndexByte(text, '{'), strings.LastIndexByte(text, '}')
	if a < 0 || b < a {
		return v, errors.New("no JSON object")
	}
	if err := json.Unmarshal([]byte(text[a:b+1]), &v); err != nil {
		return Verdict{}, err
	}
	if v.Verdict != "pass" && v.Verdict != "block" {
		return Verdict{}, fmt.Errorf("verdict %q is not pass or block", v.Verdict)
	}
	return v, nil
}

func findingLines(fs []Finding, summary string) string {
	var out []string
	for _, f := range fs {
		if f.Severity != "blocking" {
			continue
		}
		where := f.Path
		if f.Line > 0 {
			where += ":" + strconv.Itoa(f.Line)
		}
		out = append(out, strings.TrimSpace("- "+strings.TrimSpace(where+" "+f.Title)+". "+f.Body))
	}
	if len(out) == 0 {
		return summary
	}
	return strings.Join(out, "\n")
}

func repairedText(w Item) string {
	if !w.Repaired {
		return ""
	}
	return "One repair run followed (" + w.Step + "). Its commits are not reviewed."
}

func draftDoc(w Item, commits, checks string) string {
	var b strings.Builder
	fmt.Fprintf(&b, "# MR draft: %s\n\nProject %s, branch `%s` at `%s`. Not pushed.\n\n", w.Branch, w.Project, w.Branch, short(w.Tip))
	fmt.Fprintf(&b, "## Title\n\n%s\n\n## Description\n\n%s\n\n", cmp.Or(w.Review.MR.Title, "(the review gave none)"), cmp.Or(w.Review.MR.Description, "(the review gave none)"))
	fmt.Fprintf(&b, "## Review\n\n%s\n\n", w.Review.Summary)
	for _, f := range w.Review.Findings {
		fmt.Fprintf(&b, "- **%s** %s `%s:%d` %s\n", f.Severity, f.Title, f.Path, f.Line, f.Body)
	}
	if t := repairedText(w); t != "" {
		fmt.Fprintf(&b, "\n%s\n\n%s\n", t, w.Cause)
	}
	fmt.Fprintf(&b, "\n## Checks\n\n%s\nThe remote pipeline runs after the push.\n\n## Commits\n\n%s\n", checks, commits)
	return b.String()
}

// ReviewLow is the kind of a review of a Low item: a review on the smaller model (item_527).
const ReviewLow = "review-low"

var (
	itemNumber = regexp.MustCompile(`^item_\d+`)
	lowItem    = regexp.MustCompile(`(?m)^> Complexity:\s*Low\b`)
)

// reviewKind reads the item on main: a branch cannot lower its own review.
func reviewKind(root, ref string) string {
	n := itemNumber.FindString(ref)
	if root == "" || n == "" {
		return "review"
	}
	docs, _ := filepath.Glob(filepath.Join(root, "logics", "backlog", n+"_*.md"))
	if len(docs) != 1 {
		return "review"
	}
	if b, err := os.ReadFile(docs[0]); err != nil || !lowItem.Match(b) {
		return "review"
	}
	return ReviewLow
}

func reviewPrompt(home string, w Item, p Project, base string) string {
	item := ""
	if w.Ref != "" {
		item = "\nThe branch builds the Logics item " + w.Ref + ": check its acceptance criteria."
	}
	mr := ""
	if p.Scope == "work" {
		mr = `,
  "mr": {"title": "MR title, same style as the recent commits on ` + w.Main + `", "description": "MR description in French, on the repo's MR template when it has one. Short and declarative. Say only what the diff shows."}`
	}
	ledgers := filepath.Join(home, "local", "reviews")
	return fmt.Sprintf(`Review the branch %s of project %s. You only read: change nothing.%s

1. Read the change alone: git diff %s...HEAD and git log %s..HEAD. Open other files only where the diff needs them.
2. Read the review ledgers with the Read tool: %s and, when it exists, %s. Check every row against the diff.
3. Then the repo's own review checklist if it has one, correctness, failure paths and tests.

A finding is blocking when the branch must not reach %s with it: a bug, lost data, a broken rule of the repo, an acceptance criterion that is not met. Everything else is a suggestion or a nit. No AI attribution in any text.

Your final message is ONE JSON object and nothing else:
{"verdict": "pass or block", "summary": "one or two sentences",
  "findings": [{"severity": "blocking|suggestion|nit|question", "title": "short", "path": "file", "line": 0, "body": "what is wrong and the fix"}]%s}
`, w.Branch, w.Project, item, base, base, filepath.Join(ledgers, "common.md"), filepath.Join(ledgers, filepath.Base(p.Path)+".md"), w.Main, mr)
}

func repairPrompt(home string, w Item) string {
	var why string
	switch w.Step {
	case StepRebase:
		why = fmt.Sprintf("The branch does not rebase on %s. Rebase it on the newer of %s and its remote copy, and solve the conflicts so that both sides keep working. Continue with git -c core.editor=true rebase --continue, which opens no editor.", w.Main, w.Main)
	case StepCheck:
		why = "The project's checks are red on the branch after its rebase. Fix the cause in the code, never by weakening a check."
	default:
		why = "The review of the branch blocks it. Fix the findings below. When one is wrong, leave the code and say why in your report."
	}
	return fmt.Sprintf(`Repair the branch %s of project %s. This is its only repair round.
Read %s first, then the repo CLAUDE.md.
%s

%s

Work and commit only in this worktree, on this branch. Do nothing beyond the repair.
End state: the cause above is gone, the repo's tests pass, everything is committed.
Core lands the branch after you. Never push, merge, mail or post.
`, w.Branch, w.Project, filepath.Join(home, "local", "owner-prefs.md"), why, w.Cause)
}
