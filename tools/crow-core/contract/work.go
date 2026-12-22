package contract

// WorkItem is one row of the core work feed (item_202): every piece of work core can see,
// whatever made it, in one shape. Nest and the deck read GET /api/state/work instead of
// joining sessions, runs, parked sessions, MRs and missions themselves.
type WorkItem struct {
	ID      string `json:"id"`      // <kind>:<source id>, stable while the source lives
	Kind    string `json:"kind"`    // WorkKinds
	Project string `json:"project"` // registry name when matched, else the source's own name
	State   string `json:"state"`   // WorkStates
	Title   string `json:"title"`
	// Since is when the work started (or last changed for MRs and missions), RFC 3339.
	Since string `json:"since,omitempty"`
	// WaitS is how long a needs item has waited on the owner, in seconds.
	WaitS *int64 `json:"wait_s,omitempty"`
	// ResetsAt is when a sleeping item's usage limit resets, RFC 3339.
	ResetsAt string `json:"resets_at,omitempty"`
	// Why says what makes the state, in a few words (waiting on a prompt, red pipeline).
	Why string `json:"why,omitempty"`
	// Sub says what a run is about: the end state of its mission, else the first line of its prompt.
	Sub     string     `json:"sub,omitempty"`
	Mission string     `json:"mission,omitempty"` // mission id when the work belongs to one
	Source  WorkSource `json:"source"`
	// Push is set on a finished run whose commits are not on its remote (item_391).
	Push *WorkPush `json:"push,omitempty"`
	// Land is set on a finished run of a personal project whose commits are not on main (item_499).
	Land *WorkLand `json:"land,omitempty"`
	// OpenMR is set on a finished run of a work project whose pushed branch has no MR yet (item_499).
	OpenMR *WorkOpenMR `json:"open_mr,omitempty"`
}

// WorkLand is what Land on main of a finished run would do (item_499, crow-core land).
type WorkLand struct {
	Branch  string   `json:"branch"`
	Main    string   `json:"main"`
	Cwd     string   `json:"cwd,omitempty"`     // the run worktree
	Count   int      `json:"count"`             // the run's own commits off main
	Commits []string `json:"commits,omitempty"` // every commit that reaches main, unpushed local main commits included ("<sha> <subject>")
	State   string   `json:"state,omitempty"`   // empty: ready; landing: a landing runs; stopped: the last landing stopped
	Step    string   `json:"step,omitempty"`    // where a stopped landing stopped
	Reason  string   `json:"reason,omitempty"`  // why it stopped
}

// WorkOpenMR is a pushed work branch that waits on its MR (item_499).
type WorkOpenMR struct {
	Branch string `json:"branch"`
	Cwd    string `json:"cwd,omitempty"`
}

// Resolvable is true when a needs item carries an action that resolves it: a finished run
// lands, pushes or opens its MR, a failed run retries (item_499). Other kinds are answered live.
func (it WorkItem) Resolvable() bool {
	if it.Kind != WorkRun || it.State != "needs" {
		return true
	}
	return it.Land != nil || (it.Push != nil && it.Push.Allowed) || it.OpenMR != nil
}

// WorkPush is what a Push of a finished run's branch would send (item_391).
type WorkPush struct {
	Remote   string   `json:"remote"`
	Branch   string   `json:"branch"`
	Unpushed int      `json:"unpushed"`          // the run's own commits not on the upstream
	Commits  []string `json:"commits,omitempty"` // every commit the push sends, other work's included ("<sha> <subject>")
	Allowed  bool     `json:"allowed"`           // false on main of a work repo: the push needs an MR branch
	Scope    string   `json:"scope,omitempty"`   // the project's registry scope (work, personal): Push all takes personal runs only
}

// WorkSource points back at the row a work item comes from: the section and its key there.
type WorkSource struct {
	Section string `json:"section"` // dispatch, sessions, mrs, pipelines (main branch), missions
	Ref     string `json:"ref"`     // pid, run id, conversation id, MR url, mission id
}

// Work kinds.
const (
	WorkSession = "session"
	WorkRun     = "run"
	WorkParked  = "parked"
	WorkMR      = "mr"
	WorkMission = "mission"
)

var WorkKinds = []string{WorkSession, WorkRun, WorkParked, WorkMR, WorkMission}

// Work states, most urgent first (the Nest planet order of item_199). idle is a live
// session at its prompt after a finished turn: not done until the session closes (item_373).
var WorkStates = []string{"failed", "needs", "working", "sleeping", "queued", "idle", "done"}

// WorkRank orders states for sorting: lower is more urgent.
func WorkRank(state string) int {
	for i, s := range WorkStates {
		if s == state {
			return i
		}
	}
	return len(WorkStates)
}
