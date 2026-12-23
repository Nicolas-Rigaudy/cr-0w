package contract

// WorkItem is one row of the core work feed (item_202): every piece of work core can see,
// whatever made it, in one shape. Nest and the deck read GET /api/state/work instead of
// joining sessions, runs, parked sessions, MRs and missions themselves.
type WorkItem struct {
	ID      string `json:"id"`      // <kind>:<source id>, stable while the source lives
	Kind    string `json:"kind"`    // WorkKinds: the type of the unit; WorkKind says what the work is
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
	// Ask is the open question of a finished run. It stands next to Push, Land and OpenMR (item_553).
	Ask *WorkAsk `json:"ask,omitempty"`
	// OpenMR is set on a finished run of a work project whose pushed branch has no MR yet (item_499).
	OpenMR *WorkOpenMR `json:"open_mr,omitempty"`
	// WorkKind is what the work is (item_494): the mission kind (build, plan, review...) or, for a
	// run without a mission, the crow dispatch kind (build, ritual..., task or mech on older runs). Kind above stays the
	// type of the unit. Empty on sessions, parked sessions and MRs.
	WorkKind string `json:"work_kind,omitempty"`
	// Round is the version a core-run mission is on, RoundsCap the most its kind allows.
	Round     int `json:"round,omitempty"`
	RoundsCap int `json:"rounds_cap,omitempty"`
	// CostUSD sums the known costs of the attempts; nil when none is known (a live run has none yet).
	CostUSD *float64 `json:"cost_usd,omitempty"`
	// BudgetUSD is the mission's budget, else the budget of its latest run.
	BudgetUSD *float64 `json:"budget_usd,omitempty"`
	// Attempts are the runs of a mission, oldest first; a run without a mission lists itself.
	Attempts []WorkAttempt `json:"attempts,omitempty"`
	// Live is true on a session the owner has open: a terminal is attached to it.
	Live bool `json:"live,omitempty"`
	// OverBudget is set when the last run delivered its report, then crossed its budget:
	// "over budget $5.02 of $5" (item_486).
	OverBudget string `json:"over_budget,omitempty"`
}

// WorkAsk is the question an ended run left, asked in the Inbox (item_553).
type WorkAsk struct {
	ID     string `json:"id"` // inbox row id, ask/<id>
	Title  string `json:"title"`
	State  string `json:"state"`            // open: waits on the owner; failed: answered, its fresh run could not start
	Reason string `json:"reason,omitempty"` // why it could not
	Since  string `json:"since,omitempty"`
}

// WorkAttempt is one run of a work unit (item_494). The fields from State on are set only on a
// mission's run the dispatch section still lists: they are what its own row would say.
type WorkAttempt struct {
	Run     string   `json:"run"`
	Started string   `json:"started,omitempty"`
	Ended   string   `json:"ended,omitempty"` // empty while it runs, or when its end is unknown
	Account string   `json:"account,omitempty"`
	CostUSD *float64 `json:"cost_usd,omitempty"`
	Cold    bool     `json:"cold"` // true: a fresh conversation; false: it continued an earlier run's

	State    string      `json:"state,omitempty"` // WorkStates
	Project  string      `json:"project,omitempty"`
	Title    string      `json:"title,omitempty"`
	Why      string      `json:"why,omitempty"`
	Sub      string      `json:"sub,omitempty"`
	Since    string      `json:"since,omitempty"`
	WaitS    *int64      `json:"wait_s,omitempty"`
	ResetsAt string      `json:"resets_at,omitempty"`
	Push     *WorkPush   `json:"push,omitempty"`
	Land     *WorkLand   `json:"land,omitempty"`
	OpenMR   *WorkOpenMR `json:"open_mr,omitempty"`
	Ask      *WorkAsk    `json:"ask,omitempty"`
	// OverBudget is set on a run whose report was taken although it crossed its budget:
	// "over budget $5.02 of $5" (item_486).
	OverBudget string `json:"over_budget,omitempty"`
}

// WorkLand is what Land on main of a finished run would do (item_499, crow-core land).
type WorkLand struct {
	Branch  string   `json:"branch"`
	Main    string   `json:"main"`
	Cwd     string   `json:"cwd,omitempty"`     // the run worktree
	Count   int      `json:"count"`             // the run's own commits off main
	Commits []string `json:"commits,omitempty"` // every commit that reaches main, later branch commits and unpushed local main commits included ("<sha> <subject>")
	State   string   `json:"state,omitempty"`   // empty: ready; landing: a landing runs; queued: tapped or auto, it lands by itself; stopped: the last landing stopped; unclear: the branch of its commits is not known
	Step    string   `json:"step,omitempty"`    // where a stopped landing stopped, or the step a running one is at
	Since   string   `json:"since,omitempty"`   // when the running landing started or the waiting tap came, RFC 3339
	Reason  string   `json:"reason,omitempty"`  // why it stopped, what a queued one waits for, or why it is unclear
	Auto    bool     `json:"auto,omitempty"`    // nobody tapped: the run lands by itself, Keep on branch stops it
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
// paused is work cut by its budget before it delivered: Continue raises the budget once (item_486).
var WorkStates = []string{"failed", "needs", "working", "paused", "sleeping", "queued", "idle", "done"}

// WorkRank orders states for sorting: lower is more urgent.
func WorkRank(state string) int {
	for i, s := range WorkStates {
		if s == state {
			return i
		}
	}
	return len(WorkStates)
}
