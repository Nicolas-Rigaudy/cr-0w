// Package work builds the core work feed (item_202): live sessions, dispatch runs,
// sessions parked on a usage limit, merge requests and missions folded into one list of
// contract.WorkItem. The project and state rules are the ones Nest's hero used
// (tools/nest/src/hero/model.ts, data/state.ts), moved here so every surface agrees.
//
// The script sections come in as decoded JSON (map[string]any) because their shape is
// the script contract's, not a Go type; a missing or odd field reads as empty.
package work

import (
	"cmp"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"crow-core/contract"
	landpkg "crow-core/internal/land"
)

// Input is everything the feed is built from. A nil section contributes nothing.
type Input struct {
	Projects map[string]any // crow-registry json
	Dispatch map[string]any // crow-runs json
	Sessions map[string]any // crow-sessions list --json
	MRs      map[string]any // crow-mrs json
	Missions []contract.Mission
	Inbox    []contract.InboxItem // open rows are enough
	Now      time.Time
	// Asking holds the cdx launcher pid of each session with an open crow ask, to its title.
	Asking map[int]string
	// Parent returns a process's parent pid (0 when unknown): it walks a session up to its launcher.
	Parent func(pid int) int
	// Signals holds the stored run signals by run id (item_457).
	Signals map[string][]contract.RunSignal
	// Questions are the asks of ended runs, by run id (item_553).
	Questions map[string]contract.WorkAsk
	// RoundsCap is the most versions a mission kind allows, 0 when unknown (item_494).
	RoundsCap func(kind string) int
	// AutoLand are the finished runs that land without a tap, by run id, with what comes first (item_552).
	AutoLand map[string]string
	// LandRows is what the land stage knows of finished runs and crow-runs does not, by run id.
	LandRows map[string]landpkg.Row
}

// DoneFor keeps a done or cancelled mission in the feed this long after its last change.
const DoneFor = 24 * time.Hour

// IdleDone files a session idle at its prompt this long as done (item_376): it stays open.
const IdleDone = 4 * time.Hour

// Project is one registry row. Check holds the repo's own check commands, Hook what runs after a landing.
type Project struct {
	Name, Short, Path, Scope string
	Land                     string // auto or ask, empty when never landed
	Check, Hook              []string
}

// Registry reads the registry rows of a crow-registry body.
func Registry(m map[string]any) []Project {
	var out []Project
	for _, p := range rows(m, "projects") {
		cmds := func(key string) (out []string) {
			list, _ := p[key].([]any)
			for _, c := range list {
				if s, ok := c.(string); ok && s != "" {
					out = append(out, s)
				}
			}
			return out
		}
		out = append(out, Project{Name: str(p, "name"), Short: str(p, "short"), Path: str(p, "path"), Scope: str(p, "scope"), Land: str(p, "land"), Check: cmds("check"), Hook: cmds("land_hook")})
	}
	return out
}

// ProjectOfCwd is the longest registry path holding cwd, its `<path>.wt/` worktrees
// included. Empty when none does.
func ProjectOfCwd(cwd string, reg []Project) string {
	if cwd == "" {
		return ""
	}
	best, bestLen := "", -1
	for _, p := range reg {
		root := strings.TrimRight(p.Path, "/")
		if root == "" {
			continue
		}
		under := cwd == root || strings.HasPrefix(cwd, root+"/") || cwd == root+".wt" || strings.HasPrefix(cwd, root+".wt/")
		if under && len(root) > bestLen {
			best, bestLen = p.Name, len(root)
		}
	}
	return best
}

// projectOfAgent: cwd first, then the agent's own project when known, then its largest
// usage share, then its own project as given.
func projectOfAgent(a map[string]any, reg []Project, known map[string]bool) string {
	if p := ProjectOfCwd(str(a, "cwd"), reg); p != "" {
		return p
	}
	own := str(a, "project")
	if known[own] {
		return own
	}
	top, share := "", -1.0
	for _, p := range rows(a, "projects") {
		if s := num(p, "share_pct"); s > share && str(p, "name") != "" {
			top, share = str(p, "name"), s
		}
	}
	if top != "" {
		return top
	}
	return own
}

// projectByName maps a forge or mission project name to its registry name: a registry
// name or short name matches, anything else stays as given.
func projectByName(reg []Project, names ...string) string {
	for _, n := range names {
		for _, p := range reg {
			if n != "" && (p.Name == n || p.Short == n) {
				return p.Name
			}
		}
	}
	for _, n := range names {
		if n != "" {
			return n
		}
	}
	return ""
}

// MissionState folds a mission's contract state into a work state (Nest uiState).
func MissionState(m contract.Mission, inbox []contract.InboxItem) string {
	switch m.State {
	case "failed":
		return "failed"
	case "done", "cancelled":
		return "done"
	case "waiting", "review":
		if m.BudgetPaused() && asked(m.ID, inbox) == nil {
			return "paused"
		}
		return "needs"
	}
	if asked(m.ID, inbox) != nil {
		return "needs"
	}
	if m.State == "queued" {
		if n := len(m.Runs); n > 0 && m.Runs[n-1].Cause != nil && *m.Runs[n-1].Cause == "usage_limit" {
			return "sleeping"
		}
		return "queued"
	}
	return "working"
}

// asking finds the open ask of a session: the ask names the cdx launcher, a few
// processes above the session's own pid.
func (in Input) asking(pid string) (string, bool) {
	p, err := strconv.Atoi(pid)
	if err != nil || len(in.Asking) == 0 {
		return "", false
	}
	for range 6 {
		if t, ok := in.Asking[p]; ok {
			return t, true
		}
		if in.Parent == nil {
			break
		}
		if p = in.Parent(p); p <= 1 {
			break
		}
	}
	return "", false
}

// asked is the oldest open, non-FYI inbox row of a mission.
func asked(id string, inbox []contract.InboxItem) *contract.InboxItem {
	var out *contract.InboxItem
	for i := range inbox {
		r := &inbox[i]
		if r.Mission == id && r.State == "open" && r.Type != "fyi" && (out == nil || r.Created < out.Created) {
			out = r
		}
	}
	return out
}

// Build returns the feed, most urgent first.
func Build(in Input) []contract.WorkItem {
	reg := Registry(in.Projects)
	known := map[string]bool{}
	for _, p := range reg {
		known[p.Name] = true
	}
	for _, m := range in.Missions {
		known[m.Project] = true
	}
	b := builder{in: in, reg: reg, ids: map[string]bool{}, live: map[string]bool{}}
	for _, m := range in.Missions {
		b.ids[m.ID] = true
	}
	live := map[string]bool{} // run ids and session ids with a live process

	for _, a := range rows(in.Dispatch, "agents") {
		kind, ref := contract.WorkSession, str(a, "pid")
		if str(a, "kind") == "run" {
			kind, ref = contract.WorkRun, str(a, "run_id")
		}
		live[str(a, "run_id")], live[str(a, "session_id")] = true, true
		it := contract.WorkItem{
			ID: kind + ":" + ref, Kind: kind, Project: projectOfAgent(a, reg, known), State: "working",
			Title: first(str(a, "title"), str(a, "label"), str(a, "last_prompt"), str(a, "project")),
			Since: agentSince(a), Source: contract.WorkSource{Section: "dispatch", Ref: ref},
			Mission: b.linked(str(a, "mission"), str(a, "run_id"), str(a, "cwd")),
		}
		// A headless run never waits on a prompt: only a session can. A run asks through a question signal.
		it.Live, _ = a["attached"].(bool)
		it.Live = it.Live && kind == contract.WorkSession
		if str(a, "state") == "waiting" && kind == contract.WorkSession {
			it.State, it.Why = "needs", "waiting on you"
			if p, _ := a["prompt"].(map[string]any); p != nil {
				it.Why = strings.TrimSpace("asks " + str(p, "tool"))
			}
			if s, ok := a["last_activity_s"].(float64); ok {
				it.WaitS = secs(int64(s))
			}
		}
		// A run cdx and crow-runs flag as stalled needs the owner; one past 3x its usual time is slow (item_336).
		if kind == contract.WorkRun {
			if why := stallWhy(a); why != "" {
				it.Why = why
				if stalled, _ := a["stalled"].(bool); stalled {
					it.State = "needs"
				}
			} else if sig := lastSignal(a); sig != "" {
				it.Why = sig
			}
			// A run whose last signal is an open question needs the owner on Desk, never in the inbox (item_457).
			if q := openQuestion(in.Signals[ref]); q != nil && it.State != "needs" {
				it.State, it.Why = "needs", "question: "+strings.Join(strings.Fields(q.Text), " ")
				if t, err := time.Parse(time.RFC3339, q.At); err == nil {
					it.WaitS = secs(int64(in.Now.Sub(t).Seconds()))
				}
			}
		}
		// At rest while its own agent or command still runs: working, and the row says so (item_507).
		if why := str(a, "state_reason"); kind == contract.WorkSession && it.State == "working" && strings.HasPrefix(why, "waiting on ") {
			it.Why = why
		}
		// A session that finished its turn sits idle at its prompt: idle, never needs, and
		// done only once it closes and leaves the feed (item_373).
		if st := str(a, "state"); kind == contract.WorkSession && (st == "idle" || st == "done") {
			it.State, it.Why = "idle", "idle at its prompt"
			// A session that ran /wrap, or sat idle 4h, is filed done while it stays open (item_376).
			idle, _ := a["last_activity_s"].(float64)
			switch {
			case strings.HasPrefix(str(a, "last_prompt"), "/wrap"):
				it.State, it.Why = "done", "wrapped, still open"
			case time.Duration(idle)*time.Second >= IdleDone:
				it.State, it.Why = "done", "idle 4h+, still open"
			}
		}
		// A live session or run stopped by a usage limit sleeps until its reset, never moves (item_439).
		// An open question keeps it in Needs you: the owner can still answer it.
		if str(a, "state") == "limit" && it.State != "needs" {
			it.State, it.Why = "sleeping", "usage limit"
			if r, ok := a["reset_at"].(float64); ok && r > 0 {
				it.ResetsAt = time.Unix(int64(r), 0).UTC().Format(time.RFC3339)
			}
		}
		// A session that posted a crow ask waits on the owner even when idle at its prompt.
		if kind == contract.WorkSession && it.State != "needs" {
			if t, ok := in.asking(str(a, "pid")); ok {
				it.State, it.Why = "needs", "asks you in the Inbox: "+t
			}
		}
		b.live[it.ID] = true
		b.addAt(it, str(a, "cwd"), str(a, "branch"))
	}

	for _, f := range rows(in.Dispatch, "finished") {
		id := str(f, "run_id")
		if id == "" || live[id] {
			continue
		}
		st := str(f, "status")
		it := contract.WorkItem{
			ID: contract.WorkRun + ":" + id, Kind: contract.WorkRun, Project: projectByName(reg, str(f, "project")),
			State: finishedState(st), Title: first(str(f, "label"), str(f, "project")), Since: str(f, "ended_at"),
			Why: "run " + st, Source: contract.WorkSource{Section: "dispatch", Ref: id},
			Mission: b.linked(str(f, "mission"), id, ""),
		}
		if st == "budget" {
			b.budgetEnd(&it, id)
		}
		// A failed or paused run the owner dismissed, or a later run on the same work ended done: out of needs, kept in history.
		if it.State != "done" {
			if d, _ := f["dismissed"].(bool); d {
				it.State, it.Why = "done", "run "+st+", dismissed"
			} else if by := str(f, "superseded_by"); by != "" {
				it.State, it.Why = "done", "run "+st+", superseded by "+by[:min(8, len(by))]
			}
		}
		if r := str(f, "stall_reason"); r != "" && st == "stuck" {
			it.Why = "run stuck: " + stallText(r)
		}
		if why := onMainWhy(f); why != "" {
			it.State, it.Why = "done", first(autoLanded(f), "run "+st+", "+why)
		} else if by := carriedBy(rows(in.Dispatch, "finished"), f); it.State == "done" && by != "" {
			it.Why = "run " + st + ", superseded by " + by[:min(8, len(by))]
		} else if it.State == "done" {
			b.unshipped(&it, f)
		}
		b.runAsk(&it, f)
		b.addAt(it, "", str(f, "branch"))
	}

	for _, r := range rows(in.Sessions, "sessions") {
		id := str(r, "conversation_id")
		reset, err := time.Parse(time.RFC3339, str(r, "resets_at"))
		if id == "" || live[id] || str(r, "limit") == "" || err != nil || !reset.After(in.Now) {
			continue
		}
		p := ProjectOfCwd(str(r, "cwd"), reg)
		if p == "" {
			p = projectByName(reg, str(r, "project"))
		}
		b.addAt(contract.WorkItem{
			ID: contract.WorkParked + ":" + id, Kind: contract.WorkParked, Project: p, State: "sleeping",
			Title: first(str(r, "last_prompt"), str(r, "first_prompt"), p), Since: str(r, "last_event"),
			ResetsAt: str(r, "resets_at"), Why: "usage limit", Source: contract.WorkSource{Section: "sessions", Ref: id},
			Mission: b.linked(str(r, "mission"), "", str(r, "cwd")),
		}, str(r, "cwd"), str(r, "branch"))
	}
	b.byWorktree()

	for _, m := range rows(in.MRs, "mrs") {
		b.addAt(b.mr(m), "", str(m, "branch"))
	}
	for _, m := range rows(in.MRs, "mains") {
		if str(m, "state") == "failed" {
			b.add(b.mainPipeline(m))
		}
	}

	for _, m := range in.Missions {
		var it contract.WorkItem
		if IsLinked(m) {
			it = b.linkedMission(m)
		} else {
			it = b.mission(m)
		}
		// A mission with a run that still asks or works stays: the run has no row of its own (item_494).
		if it.State == "done" && b.age(it.Since) > DoneFor && !b.hasOpenRun(m.ID) {
			continue
		}
		b.add(it)
	}
	b.fold()

	slices.SortStableFunc(b.out, func(x, y contract.WorkItem) int {
		return cmp.Or(
			cmp.Compare(contract.WorkRank(x.State), contract.WorkRank(y.State)),
			cmp.Compare(waited(y), waited(x)),
			strings.Compare(y.Since, x.Since),
			strings.Compare(x.ID, y.ID),
		)
	})
	return b.out
}

type builder struct {
	in   Input
	reg  []Project
	out  []contract.WorkItem
	at   []place         // where each item of out runs, same index
	ids  map[string]bool // known mission ids
	live map[string]bool // ids of items with a live process (dispatch agents)
}

// place is the cwd and git branch a work item runs in, when known.
type place struct{ cwd, branch string }

func (b *builder) add(it contract.WorkItem) { b.addAt(it, "", "") }

func (b *builder) addAt(it contract.WorkItem, cwd, branch string) {
	b.out = append(b.out, it)
	b.at = append(b.at, place{cwd, branch})
}

// linked is the mission of a piece of work (item_203): the id it carries (a handoff
// note's Mission: line, a dispatch run's linked mission) when that mission exists, else
// the mission holding its run id or worktree.
func (b *builder) linked(own, run, cwd string) string {
	if own != "" && b.ids[own] {
		return own
	}
	return b.missionOf(run, cwd)
}

// byWorktree links unlinked work to the mission of other work in the same worktree
// (<repo>.wt/<name>). A worktree holding work of two missions links nothing more.
func (b *builder) byWorktree() {
	of := map[string]string{}
	for i, it := range b.out {
		if wt := worktreeOf(b.at[i].cwd); wt != "" && it.Mission != "" {
			if m, seen := of[wt]; seen && m != it.Mission {
				of[wt] = ""
			} else {
				of[wt] = it.Mission
			}
		}
	}
	for i := range b.out {
		if wt := worktreeOf(b.at[i].cwd); wt != "" && b.out[i].Mission == "" {
			b.out[i].Mission = of[wt]
		}
	}
}

// onBranch is the mission of linked work of a project running on a branch.
func (b *builder) onBranch(project, branch string) string {
	for i, it := range b.out {
		if branch != "" && it.Mission != "" && b.at[i].branch == branch && it.Project == project {
			return it.Mission
		}
	}
	return ""
}

// worktreeOf is the <repo>.wt/<name> folder holding cwd, empty outside worktrees.
func worktreeOf(cwd string) string {
	parts := strings.Split(cwd, "/")
	for i := 0; i+1 < len(parts); i++ {
		if len(parts[i]) > len(".wt") && strings.HasSuffix(parts[i], ".wt") && parts[i+1] != "" {
			return strings.Join(parts[:i+2], "/")
		}
	}
	return ""
}

// IsLinked says whether a mission groups work started by a handoff or a dispatch
// (mission.Ensure): a build mission running with no core run of its own.
func IsLinked(m contract.Mission) bool {
	return m.Kind == "build" && m.State == "running" && len(m.Runs) == 0
}

// mission maps a mission the core runs itself: its state is the contract state.
func (b *builder) mission(m contract.Mission) contract.WorkItem {
	st := MissionState(m, b.in.Inbox)
	it := contract.WorkItem{
		ID: contract.WorkMission + ":" + m.ID, Kind: contract.WorkMission, Project: projectByName(b.reg, m.Project),
		State: st, Title: first(m.Goal, m.ID), Since: m.Updated, Mission: m.ID,
		Source: contract.WorkSource{Section: "missions", Ref: m.ID},
	}
	if n := len(m.Runs); n > 0 && m.Runs[n-1].Ended == nil && st == "working" {
		it.Since = m.Runs[n-1].Started
	}
	if n := len(m.Runs); n > 0 && (st == "done" || st == "needs") {
		it.OverBudget = m.Runs[n-1].OverBudget
	}
	switch st {
	case "paused":
		it.Why = contract.PausedBudget
	case "queued":
		if m.Held != "" {
			it.Why = oneLineWhy(m.Held)
		}
	case "needs":
		from := m.Updated
		if r := asked(m.ID, b.in.Inbox); r != nil {
			from, it.Why = r.Created, r.Type
		} else if m.Incident != "" {
			// Parked with no row: a report that did not parse (item_461) says why.
			it.Why = oneLineWhy(m.Incident)
		} else {
			it.Why = m.State
		}
		it.WaitS = secs(int64(b.age(from) / time.Second))
	case "done":
		// A mission the core ran itself: its report, else how its last run ended.
		it.Why = ownOutcome(m)
		if n := len(m.Runs); it.Why == NoWork && n > 0 && m.Runs[n-1].Cause != nil {
			it.Why = "run " + *m.Runs[n-1].Cause
		}
	case "failed":
		// A run can end done and the mission still fail on its output: the move's
		// reason says why, the run cause only when the run itself failed.
		if n := len(m.Runs); n > 0 && m.Runs[n-1].Cause != nil && *m.Runs[n-1].Cause != "done" {
			it.Why = *m.Runs[n-1].Cause
		}
		if m.Reason != "" {
			it.Why = m.Reason
		}
		if m.Incident != "" {
			it.Why = oneLineWhy(m.Incident)
		}
	}
	return it
}

// linkedMission maps a linked mission: its state is the most urgent state of the work
// linked to it (failed > needs > working > paused > sleeping > queued > idle), done once all of it is
// done. A failure or a budget pause counts only while no newer work exists: after it, the state rolls up
// from the newer work alone. An open inbox ask still makes it needs. With no work in
// sight it is done since its last linked work ended, so it leaves the feed DoneFor later.
// Skipped: an MR in needs on a branch a live session or run of the mission, not done, works on (item_472).
// A live session filed done reads idle.
func (b *builder) linkedMission(m contract.Mission) contract.WorkItem {
	if asked(m.ID, b.in.Inbox) != nil {
		return b.mission(m)
	}
	it := b.mission(m)
	working := map[string]bool{} // branches a live session or run of the mission works on
	for i, w := range b.out {
		if w.Mission == m.ID && b.live[w.ID] && w.State != "done" && b.at[i].branch != "" {
			working[b.at[i].branch] = true
		}
	}
	var work []*contract.WorkItem
	var failed *contract.WorkItem
	latest := ""
	for i := range b.out {
		w := &b.out[i]
		if w.Kind == contract.WorkMission || w.Mission != m.ID ||
			(w.Kind == contract.WorkMR && w.State == "needs" && working[b.at[i].branch]) {
			continue
		}
		if b.live[w.ID] && w.Kind == contract.WorkSession && w.State == "done" {
			c := *w
			c.State = "idle"
			w = &c
		}
		work = append(work, w)
		if (w.State == "failed" || w.State == "paused") && (failed == nil || at(w.Since).After(at(failed.Since))) {
			failed = w
		}
		latest = later(latest, w.Since)
	}
	for _, r := range rows(b.in.Sessions, "sessions") {
		if str(r, "mission") == m.ID {
			latest = later(latest, str(r, "last_event")) // parked sessions past their reset
		}
	}
	if latest == "" {
		latest = m.Updated // no linked work seen: the mission's own last change
	}
	if failed != nil {
		var newer []*contract.WorkItem
		for _, w := range work {
			if w.State != "failed" && w.State != "paused" && at(w.Since).After(at(failed.Since)) {
				newer = append(newer, w)
			}
		}
		if len(newer) > 0 {
			work = newer
		}
	}
	var top *contract.WorkItem
	for _, w := range work {
		if top == nil || contract.WorkRank(w.State) < contract.WorkRank(top.State) {
			top = w
		}
	}
	if top == nil {
		it.State, it.Why, it.Since = "done", ownOutcome(m), latest
		return it
	}
	it.State, it.Why, it.WaitS, it.ResetsAt, it.Since = top.State, top.Kind+": "+top.Why, top.WaitS, top.ResetsAt, top.Since
	if top.Why == "" {
		it.Why = top.Kind
	}
	if top.State == "done" {
		it.Why, it.Since = doneWhy(*top), latest
	}
	return it
}

// NoWork is the Why of a done mission that never linked any work nor wrote a version.
const NoWork = "no work started"

// ownOutcome names what a mission with no linked work produced itself (item_459): its
// last report version, else no work started.
func ownOutcome(m contract.Mission) string {
	if m.Version > 0 {
		return "report v" + strconv.Itoa(m.Version)
	}
	return NoWork
}

// doneWhy names the finished work behind a done mission: session closed, run done.
func doneWhy(w contract.WorkItem) string {
	switch {
	case w.Kind == contract.WorkSession:
		return "session closed"
	case w.Kind == contract.WorkRun && strings.HasPrefix(w.Why, "run "):
		return w.Why
	case w.Why == "":
		return w.Kind + " done"
	}
	return w.Kind + ": " + w.Why
}

// Settle names the outcome of done missions from work added after Build (closed sessions):
// a mission that read "no work started" reads "session closed" when one of its sessions closed.
func Settle(items []contract.WorkItem) {
	for i := range items {
		m := &items[i]
		if m.Kind != contract.WorkMission || m.State != "done" || m.Why != NoWork {
			continue
		}
		for _, w := range items {
			if w.Kind == contract.WorkSession && w.State == "done" && w.Mission == m.Mission {
				m.Why = "session closed"
				m.Since = later(m.Since, w.Since)
			}
		}
	}
}

// at parses an RFC 3339 time; the zero time when it does not parse.
func at(ts string) time.Time {
	t, _ := time.Parse(time.RFC3339, ts)
	return t
}

// later is the later of two RFC 3339 times.
func later(a, b string) string {
	if at(b).After(at(a)) {
		return b
	}
	return a
}

// age is how long ago an RFC 3339 time was; zero when it does not parse.
func (b *builder) age(ts string) time.Duration {
	t, err := time.Parse(time.RFC3339, ts)
	if err != nil {
		return 0
	}
	return max(0, b.in.Now.Sub(t))
}

// missionOf finds the mission a run or a worktree belongs to: the run id among its runs,
// else its worktree holding cwd.
func (b *builder) missionOf(run, cwd string) string {
	for _, m := range b.in.Missions {
		for _, r := range m.Runs {
			if run != "" && r.Run == run {
				return m.ID
			}
		}
	}
	for _, m := range b.in.Missions {
		if wt := strings.TrimRight(deref(m.Worktree), "/"); cwd != "" && wt != "" && (cwd == wt || strings.HasPrefix(cwd, wt+"/")) {
			return m.ID
		}
	}
	return ""
}

// mr maps one merge request. The owner owes it when a review is asked of them and not ended
// (approved, or reviewed on the current head), or when
// it is theirs and the pipeline is red or threads are open. A running pipeline works;
// the rest waits on others (queued).
func (b *builder) mr(m map[string]any) contract.WorkItem {
	url := first(str(m, "url"), str(m, "repo")+str(m, "ref"))
	it := contract.WorkItem{
		ID: contract.WorkMR + ":" + url, Kind: contract.WorkMR,
		Project: projectByName(b.reg, str(m, "name"), str(m, "project")), State: "queued",
		Title: strings.TrimSpace(str(m, "ref") + " " + str(m, "title")), Since: str(m, "updated"),
		Source: contract.WorkSource{Section: "mrs", Ref: url},
	}
	draft, _ := m["draft"].(bool)
	mine := str(m, "role") == "AUTHOR" || str(m, "role") == "ASSIGNEE"
	open := int(num(m, "threads_open"))
	approved, _ := m["approved"].(bool)
	rv, _ := m["reviewed"].(map[string]any)
	switch {
	case str(m, "role") == "REVIEWER" && !draft && approved:
		it.Why = "approved"
	case str(m, "role") == "REVIEWER" && !draft && rv != nil:
		// The owner ended the review on this head (crow-review-run approve or wait): the author owes the next move.
		it.Why = "waiting on author"
		if str(rv, "as") == "approved" {
			it.Why = "approved"
		}
	case str(m, "role") == "REVIEWER" && !draft && m["rereview"] != nil:
		// The owner ended a review on an older head and the author pushed since: look again.
		it.State, it.Why = "needs", "author pushed since your review"
		it.WaitS = secs(int64(b.age(str(m, "updated")) / time.Second))
	case str(m, "role") == "REVIEWER" && !draft:
		it.State, it.Why = "needs", "review asked"
		it.WaitS = secs(int64(b.age(first(str(m, "created"), str(m, "updated"))) / time.Second))
	case mine && str(m, "pipeline") == "failed":
		it.State, it.Why = "failed", pipelineWhy(m)
	case mine && open > 0:
		it.State, it.Why = "needs", threadsWhy(open)
		it.WaitS = secs(int64(b.age(str(m, "updated")) / time.Second))
	case str(m, "pipeline") == "running":
		it.State, it.Why = "working", "pipeline running"
	case draft:
		it.Why = "draft"
	default:
		it.Why = "waiting on review"
	}
	for _, ms := range b.in.Missions {
		if (deref(ms.MR) != "" && deref(ms.MR) == url) ||
			(deref(ms.Branch) != "" && deref(ms.Branch) == str(m, "branch") && projectByName(b.reg, ms.Project) == it.Project) {
			it.Mission = ms.ID
			break
		}
	}
	if it.Mission == "" {
		it.Mission = b.onBranch(it.Project, str(m, "branch"))
	}
	return it
}

// mainPipeline maps a red default-branch pipeline (crow-mrs mains, item_456): no MR carries it,
// so it is its own row, named after the first failed job.
func (b *builder) mainPipeline(m map[string]any) contract.WorkItem {
	url := first(str(m, "url"), str(m, "repo")+"@"+str(m, "branch"))
	why := "main pipeline failed"
	if job := pipelineJob(m); job != "" {
		why += ": " + job
	}
	return contract.WorkItem{
		ID: contract.WorkMR + ":" + url, Kind: contract.WorkMR,
		Project: projectByName(b.reg, str(m, "name"), str(m, "project")), State: "failed",
		Title: strings.TrimSpace(str(m, "branch") + " pipeline"), Since: str(m, "at"), Why: why,
		Source: contract.WorkSource{Section: "pipelines", Ref: url},
	}
}

// pipelineWhy names the first failed job of a red pipeline (crow-mrs jobs), a job allowed to fail skipped.
func pipelineWhy(m map[string]any) string {
	if job := pipelineJob(m); job != "" {
		return "pipeline failed: " + job
	}
	return "pipeline failed"
}

// pipelineJob is the first failed job that may not fail, else empty.
func pipelineJob(m map[string]any) string {
	jobs, _ := m["jobs"].([]any)
	for _, j := range jobs {
		job, _ := j.(map[string]any)
		if allowed, _ := job["allowed"].(bool); str(job, "state") == "failed" && !allowed && str(job, "name") != "" {
			return str(job, "name")
		}
	}
	return ""
}

func threadsWhy(n int) string {
	if n == 1 {
		return "1 thread open"
	}
	return fmt.Sprintf("%d threads open", n)
}

// unshipped files a run that ended done with commits off its remote or off main as needs
// (item_391, item_499). One ask per run, with the action that finishes it:
//   - personal: Land on main (crow-core land), pushed or not; a stopped landing names its step;
//   - work: Push the branch, then Open MR once it is pushed, then done once the MR exists.
//
// Keep on branch (a dismiss) files any of them done. Each refresh re-reads the git state.
func (b *builder) unshipped(it *contract.WorkItem, f map[string]any) {
	s, _ := f["shipping"].(map[string]any)
	row := b.in.LandRows[it.Source.Ref]
	if row.Branch != "" { // its repair rewrote the commits crow-runs looks for
		list := make([]any, len(row.Commits))
		for i, c := range row.Commits {
			list[i] = c
		}
		s = map[string]any{"branch": row.Branch, "main": row.Main, "cwd": row.Cwd, "unlanded": float64(len(list)), "to_land": list}
	}
	if s == nil {
		return
	}
	branch, main := str(s, "branch"), first(str(s, "main"), "main")
	unpushed, unlanded := int(num(s, "unpushed")), int(num(s, "unlanded"))
	land, _ := f["land"].(map[string]any) // the latest landing outcome of this run (item_275)
	// A landed run is done: its branch was rebased, so counts read off the old tip do not ask again.
	if str(land, "state") == "landed" {
		it.Why = first(autoLanded(f), "run done, landed on "+first(str(land, "main"), main)+" as "+shortSHA(str(land, "commit")))
		return
	}
	if unpushed == 0 && unlanded == 0 {
		return
	}
	if row.Quiet != "" { // a run of the land stage: the run it worked for asks
		it.Why = "run done, " + row.Quiet
		return
	}
	if row.Stop != nil && land == nil {
		land = map[string]any{"state": row.Stop.State, "step": row.Stop.Step, "reason": row.Stop.Reason}
	}
	if d, _ := f["dismissed"].(bool); d {
		it.Why = "run done, " + commitsText(max(unpushed, unlanded)) + " kept on " + branch
		return
	}
	scope := b.scope(it.Project)
	if scope == "work" && unpushed == 0 && b.hasMR(it.Project, branch) {
		it.Why = "run done, MR open for " + branch // the MR row carries on
		return
	}
	it.State, it.WaitS = "needs", secs(int64(b.age(it.Since)/time.Second))
	cwd := first(str(s, "cwd"), str(f, "cwd")) // the worktree of its commits, when it started elsewhere (item_550)
	if scope == "personal" {
		n := max(unlanded, unpushed)
		words, auto := b.in.AutoLand[it.Source.Ref]
		if why := str(s, "unclear"); why != "" && !auto { // unclear while its repair rebases: the land stage has it
			it.Land = &contract.WorkLand{Branch: branch, Main: main, Cwd: cwd, Count: n, State: "unclear", Reason: why}
			it.Why = "Cannot land from here: " + why
			return
		}
		l := &contract.WorkLand{Branch: branch, Main: main, Cwd: cwd, Count: n, Commits: lines(s, "to_land")}
		if len(l.Commits) == 0 {
			l.Commits = lines(s, "to_push")
		}
		it.Why = fmt.Sprintf("Ready to land: %s on %s", commitsText(n), branch)
		if why := landWhy(land); why != "" {
			l.State, l.Step, l.Reason = "stopped", first(str(land, "step"), "a step"), str(land, "reason")
			it.Why = why
		}
		if auto { // no ask: the land stage has it or takes it next (item_552)
			l.State, l.Auto, l.Step, l.Reason = "queued", true, "", words
			it.State, it.WaitS = "queued", nil
			it.Why = fmt.Sprintf("%s on %s will land by %s %s", commitsText(n), branch, itself(n), words)
		}
		it.Land = l
		return
	}
	if unpushed == 0 || branch == main {
		// Pushed, no MR yet; or committed on main of a work repo, which never pushes: an MR branch is the way.
		it.OpenMR = &contract.WorkOpenMR{Branch: branch, Cwd: cwd}
		if branch == main {
			it.Why = fmt.Sprintf("%s on %s: open an MR from a branch", commitsText(max(unpushed, unlanded)), main)
		} else {
			it.Why = fmt.Sprintf("%s pushed on %s, no MR yet", commitsText(unlanded), branch)
		}
		return
	}
	push := &contract.WorkPush{Remote: str(s, "remote"), Branch: branch, Unpushed: unpushed, Allowed: true, Scope: scope, Commits: lines(s, "to_push")}
	it.Why = fmt.Sprintf("%s not pushed (%s)", commitsText(unpushed), branch)
	it.Push = push
}

func itself(n int) string {
	if n == 1 {
		return "itself"
	}
	return "themselves"
}

// autoLanded words a landing that went without a tap (item_552), else empty: nobody saw it happen.
func autoLanded(f map[string]any) string {
	land, _ := f["land"].(map[string]any)
	if auto, _ := land["auto"].(bool); !auto || str(land, "state") != "landed" {
		return ""
	}
	n := int(num(land, "commits"))
	return fmt.Sprintf("run done, %s from %s landed by %s on %s as %s, check green (%s)", commitsText(n), str(land, "branch"),
		itself(n), first(str(land, "main"), "main"), shortSHA(str(land, "commit")), str(land, "check"))
}

// onMainWhy words a run whose whole branch is on main, however it landed (crow-runs on_main,
// item_545), else empty. It closes the row whatever way the run ended.
func onMainWhy(f map[string]any) string {
	on, _ := f["on_main"].(map[string]any)
	if on == nil {
		return ""
	}
	why := "landed on " + first(str(on, "main"), "main")
	if c := str(on, "commit"); c != "" {
		why += " as " + shortSHA(c)
	}
	return why
}

// carriedBy is the later run that finished the work of f on the same checkout and branch, else
// empty: that run asks to ship the commits of both. On another branch f still asks for its own.
func carriedBy(finished []map[string]any, f map[string]any) string {
	by, cwd, branch := str(f, "superseded_by"), str(f, "cwd"), str(f, "branch")
	if by == "" || cwd == "" || branch == "" {
		return ""
	}
	for _, x := range finished {
		if str(x, "run_id") == by && str(x, "cwd") == cwd && str(x, "branch") == branch {
			return by
		}
	}
	return ""
}

// lines reads a list of strings of a shipping block.
func lines(s map[string]any, key string) []string {
	var out []string
	list, _ := s[key].([]any)
	for _, c := range list {
		if line, ok := c.(string); ok {
			out = append(out, line)
		}
	}
	return out
}

// hasMR is true when an open MR of the project has this source branch (crow-mrs).
func (b *builder) hasMR(project, branch string) bool {
	for _, m := range rows(b.in.MRs, "mrs") {
		if str(m, "branch") == branch && projectByName(b.reg, str(m, "name"), str(m, "project")) == project {
			return true
		}
	}
	return false
}

// landWhy is the needs text of a landing that stopped: the step and its reason.
func landWhy(land map[string]any) string {
	if str(land, "state") != "needs" {
		return ""
	}
	why := "Landing stopped at " + landpkg.StepWords(str(land, "step"))
	if r := str(land, "reason"); r != "" {
		why += ": " + r
	}
	return why
}

func shortSHA(s string) string { return s[:min(8, len(s))] }

// scope is a registry project's scope (work or personal), empty when unknown.
func (b *builder) scope(project string) string {
	for _, p := range b.reg {
		if p.Name == project {
			return p.Scope
		}
	}
	return ""
}

func commitsText(n int) string {
	if n == 1 {
		return "1 commit"
	}
	return fmt.Sprintf("%d commits", n)
}

// finishedState maps a finished dispatch run status (crow-runs run_state).
func finishedState(status string) string {
	switch status {
	case "failed", "stuck":
		return "failed"
	case "budget":
		return "paused"
	case "limit":
		return "sleeping"
	}
	return "done"
}

// budgetEnd words a run its budget cut: paused, or done once it delivered or its mission moved on.
func (b *builder) budgetEnd(it *contract.WorkItem, run string) {
	st, label := contract.BudgetEnd(b.in.Missions, run)
	switch {
	case st == "paused":
		it.Why = label
	case label == "":
		it.State, it.Why = "done", "run budget"
	default:
		it.State, it.Why, it.OverBudget = "done", "run done", label
	}
}

// agentSince is when a live agent started: started_at, else its oldest recent action.
func agentSince(a map[string]any) string {
	if s := str(a, "started_at"); s != "" {
		return s
	}
	var ts []string
	for _, r := range rows(a, "recent") {
		if t := str(r, "ts"); t != "" {
			ts = append(ts, t)
		}
	}
	if len(ts) == 0 {
		return ""
	}
	return slices.Min(ts)
}

func waited(it contract.WorkItem) int64 {
	if it.WaitS == nil {
		return -1
	}
	return *it.WaitS
}

func secs(n int64) *int64 { return &n }

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func first(xs ...string) string {
	for _, x := range xs {
		if x = strings.TrimSpace(x); x != "" {
			return x
		}
	}
	return ""
}

func rows(m map[string]any, key string) []map[string]any {
	var out []map[string]any
	list, _ := m[key].([]any)
	for _, v := range list {
		if r, ok := v.(map[string]any); ok {
			out = append(out, r)
		}
	}
	return out
}

func str(r map[string]any, k string) string {
	switch v := r[k].(type) {
	case string:
		return v
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	}
	return ""
}

func num(r map[string]any, k string) float64 {
	switch v := r[k].(type) {
	case float64:
		return v
	case string:
		f, _ := strconv.ParseFloat(v, 64)
		return f
	}
	return 0
}

// oneLineWhy is an incident detail on one line, cut at 200 characters.
func oneLineWhy(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	if r := []rune(s); len(r) > 200 {
		s = string(r[:199]) + "…"
	}
	return s
}

// stallText is the words for a crow-runs stall reason (bin/crow-runs STALL_TEXT).
func stallText(r string) string {
	switch r {
	case "no_activity":
		return "no activity for 20 min"
	case "transcript_idle":
		return "no transcript write for 20 min"
	case "duration_exceeded":
		return "past 3x the usual time"
	}
	return strings.ReplaceAll(r, "_", " ")
}

// stallWhy is "stalled: ..." or "slow: ..." for a run row crow-runs flags, else "".
func stallWhy(a map[string]any) string {
	r := str(a, "stall_reason")
	if r == "" {
		return ""
	}
	if stalled, _ := a["stalled"].(bool); stalled {
		return "stalled: " + stallText(r)
	}
	return "slow: " + stallText(r)
}

// lastSignal is the newest signal a run sent (crow-signal), as "<level> <HH:MM>: <text>", else "".
// runAsk puts the Inbox ask of an ended run on its row, next to what the row already asks (item_553).
func (b *builder) runAsk(it *contract.WorkItem, f map[string]any) {
	q, ok := b.in.Questions[it.Source.Ref]
	if !ok {
		return
	}
	why := "asks you in the Inbox: " + q.Title
	if q.State == "failed" {
		if d, _ := f["dismissed"].(bool); d {
			return
		}
		why = "your answer could not start a run: " + q.Reason
	}
	it.Ask = &q
	if it.State == "done" {
		it.Why = why
	} else {
		it.Why += "; " + why
	}
	if it.State == "done" || it.State == "queued" {
		it.State, it.WaitS = "needs", secs(int64(b.age(q.Since)/time.Second))
	}
}

// openQuestion is the run's last signal when it is an open question, else nil.
func openQuestion(ss []contract.RunSignal) *contract.RunSignal {
	if len(ss) == 0 {
		return nil
	}
	if q := ss[len(ss)-1]; q.Open && q.Level == "question" {
		return &q
	}
	return nil
}

func lastSignal(a map[string]any) string {
	ss, _ := a["signals"].([]any)
	if len(ss) == 0 {
		return ""
	}
	m, _ := ss[len(ss)-1].(map[string]any)
	if m == nil {
		return ""
	}
	at := ""
	if t, err := time.Parse(time.RFC3339, str(m, "at")); err == nil {
		at = " " + t.Local().Format("15:04")
	}
	return str(m, "level") + at + ": " + str(m, "text")
}
