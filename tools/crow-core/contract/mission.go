package contract

import (
	"cmp"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
)

// Mission is the mission record of adr_001, as printed by crow mission list/show --json.
type Mission struct {
	ID         string   `json:"id"`
	Kind       string   `json:"kind"`
	Batch      *string  `json:"batch"`
	Scope      string   `json:"scope"`
	DataClass  string   `json:"data_class"`
	Project    string   `json:"project"`
	Goal       string   `json:"goal"`
	EndState   string   `json:"end_state"`
	Autonomy   string   `json:"autonomy"`
	Gates      []string `json:"gates"`
	State      string   `json:"state"`
	Runs       []Run    `json:"runs"`
	Version    int      `json:"version"`
	Validation *string  `json:"validation"`
	FileScope  []string `json:"file_scope"`
	Budget     Budget   `json:"budget"`
	Branch     *string  `json:"branch"`
	Worktree   *string  `json:"worktree"`
	MR         *string  `json:"mr"`
	Created    string   `json:"created"`
	Updated    string   `json:"updated"`
	// Linked marks a mission grouping a handoff or a dispatch, with no core run of its
	// own. Only the missions section sets it.
	Linked bool `json:"linked,omitempty"`
	// Position is the place the owner gave a queued mission (1 = next). A mission the
	// owner never moved has none and queues after every placed one, oldest first.
	Position *int `json:"position,omitempty"`
	// OverCap marks a queued mission the owner started now: the tick starts it past
	// the run cap.
	OverCap bool `json:"over_cap,omitempty"`
	// Reason says why the mission failed, from the move to failed. Absent otherwise.
	Reason string `json:"reason,omitempty"`
	// Incident is the detail of the last incident since the last move to queued: what
	// went wrong, in core's words. Absent otherwise.
	Incident string `json:"incident,omitempty"`
	// Held says why the tick could not start a queued mission (dispatch refused: no allowed
	// account with quota, busy checkout). Cleared by the next state move.
	Held string `json:"held,omitempty"`
	// RaisedUSD is the budget of the next run when the owner continued one cut by its budget
	// (item_486). The end of that run drops it, so later runs get the mission budget again.
	RaisedUSD float64 `json:"raised_usd,omitempty"`
	// FeedState and FeedWhy are the state the work feed derives for a linked mission:
	// done once its handoff or dispatch work has ended, while the record stays running.
	// Only the missions section and the mission detail set them.
	FeedState string `json:"feed_state,omitempty"`
	FeedWhy   string `json:"feed_why,omitempty"`
}

// RunBudget is the USD budget of the next run: the raised one, else the mission's.
func (m Mission) RunBudget() float64 {
	if m.RaisedUSD > 0 {
		return m.RaisedUSD
	}
	return m.Budget.BudgetUSD
}

// BudgetPaused reports whether a mission waits because its last run was cut by its budget
// before it delivered (item_486). A mission that also asked something waits on that row.
func (m Mission) BudgetPaused() bool {
	if m.State != "waiting" || len(m.Runs) == 0 {
		return false
	}
	r := m.Runs[len(m.Runs)-1]
	return r.Cause != nil && *r.Cause == "budget" && r.OverBudget == ""
}

// QueueCompare orders the missions of the queue: placed ones by position, then the
// rest by age (created, then id).
func QueueCompare(a, b Mission) int {
	switch {
	case a.Position != nil && b.Position != nil:
		if c := cmp.Compare(*a.Position, *b.Position); c != 0 {
			return c
		}
	case a.Position != nil:
		return -1
	case b.Position != nil:
		return 1
	}
	if c := strings.Compare(a.Created, b.Created); c != 0 {
		return c
	}
	return strings.Compare(a.ID, b.ID)
}

// Mission states, in lifecycle order.
var States = []string{"preflight", "queued", "running", "waiting", "review", "publishing", "done", "failed", "cancelled"}

// Moves lists the legal state moves of adr_001. waiting and review are parked: an answer
// sends them back to queued for a resume (item_135). done reopens (`dig` on an FYI
// report) and failed retries, both through queued. queued parks on waiting when core asks
// the owner at the resume cap (item_135). cancelled is final.
var Moves = map[string][]string{
	"preflight":  {"queued", "cancelled"},
	"queued":     {"running", "waiting", "failed", "cancelled"},
	"running":    {"waiting", "review", "done", "failed", "cancelled"},
	"waiting":    {"queued", "running", "failed", "cancelled"},
	"review":     {"queued", "running", "publishing", "done", "cancelled"},
	"publishing": {"done", "failed"},
	"done":       {"queued"},
	"failed":     {"queued", "cancelled"},
	"cancelled":  {},
}

// CanMove reports whether a mission in state from may move to state to.
func CanMove(from, to string) bool {
	for _, s := range Moves[from] {
		if s == to {
			return true
		}
	}
	return false
}

type Budget struct {
	TimeMin   int     `json:"time_min"`
	BudgetUSD float64 `json:"budget_usd"`
	Resumes   int     `json:"resumes"`
}

// Run is one cdx run of a mission. Ended, Cause and Exit are nil while it is live.
type Run struct {
	Run     string  `json:"run"`
	Mission string  `json:"mission"`
	Account string  `json:"account"`
	Version int     `json:"version"`
	Cold    bool    `json:"cold"`
	Started string  `json:"started"`
	Ended   *string `json:"ended"`
	Cause   *string `json:"cause"`
	Exit    *int    `json:"exit"`
	State   string  `json:"state"` // RunStates, from RunState
	// OverBudget is set on a run whose report was taken although it crossed its budget:
	// "over budget $5.02 of $5" (item_486).
	OverBudget string `json:"over_budget,omitempty"`
}

// RunStates are the states of a mission run, the end states in the words of crow-runs.
var RunStates = []string{"running", "done", "stopped", "failed", "stuck", "limit", "budget"}

// RunState is the state of r, from how it ended. A run that delivered its report, then crossed
// its budget is done.
func (r Run) RunState() string {
	switch {
	case r.Ended == nil:
		return "running"
	case r.OverBudget != "" || r.Cause == nil:
		return "done"
	}
	switch *r.Cause {
	case "done", "stopped", "budget":
		return *r.Cause
	case "timeout":
		return "stuck"
	case "usage_limit":
		return "limit"
	}
	return "failed"
}

// OverBudget is the incident cause of a run that delivered its report, then crossed its
// budget: the projection keeps it on the run, never as Mission.Incident.
const OverBudget = "over_budget"

// OverBudgetText words an over budget end; a nil spend names the budget alone.
func OverBudgetText(spent *float64, budget float64) string {
	of := "$" + strconv.FormatFloat(budget, 'f', -1, 64)
	switch {
	case budget <= 0 && spent == nil:
		return "over budget"
	case budget <= 0:
		return fmt.Sprintf("over budget $%.2f", *spent)
	case spent == nil:
		return "over budget of " + of
	}
	return fmt.Sprintf("over budget $%.2f of %s", *spent, of)
}

// PausedBudget words work its budget cut before it delivered (item_486).
const PausedBudget = "paused: budget"

// BudgetEnd is the state and label of a run its budget cut, read from the mission record:
// done with its over budget text once the report was taken, done without a label once the
// mission moved on, else paused.
func BudgetEnd(ms []Mission, run string) (state, label string) {
	for _, m := range ms {
		for i, r := range m.Runs {
			switch {
			case r.Run != run:
				continue
			case r.OverBudget != "":
				return "done", r.OverBudget
			case i < len(m.Runs)-1 || !m.BudgetPaused():
				return "done", ""
			}
			return "paused", PausedBudget
		}
	}
	return "paused", PausedBudget
}

// InboxItem is one row the owner answers: a version file at a gate or a parked question.
type InboxItem struct {
	ID        string   `json:"id"`
	Mission   string   `json:"mission"`
	Kind      string   `json:"kind"`
	Project   string   `json:"project"`
	Type      string   `json:"type"`
	Source    string   `json:"source"`
	Version   int      `json:"version"`
	File      string   `json:"file"`
	Ask       string   `json:"ask"`
	Verbs     []string `json:"verbs"`
	Blocking  bool     `json:"blocking"`
	Artifacts []string `json:"artifacts"`
	State     string   `json:"state"`
	Created   string   `json:"created"`
	Answered  *string  `json:"answered"`
	// Compare is filled when the inbox is read, from a crow-compare spec among the artifacts.
	Compare *Compare `json:"compare,omitempty"`
	// Followup is set on a follow-up row (item_238): who it waits on, the due date, the source line.
	Followup *Followup `json:"followup,omitempty"`
	// Session is the asking session of an ask row (item_470): Nest matches it to a live agent
	// (account and launcher pid) for the hot or cold mark.
	Session *InboxSession `json:"session,omitempty"`
	// Approval is set on an approval row (item_175): the exact text and its hash.
	Approval *InboxApproval `json:"approval,omitempty"`
}

// InboxApproval is the action the owner approves or rejects, with the text shown whole.
type InboxApproval struct {
	Action  string `json:"action"`
	Target  string `json:"target"`
	Text    string `json:"text"`
	Hash    string `json:"hash"`
	DiffRef string `json:"diff_ref,omitempty"`
	Command string `json:"command,omitempty"`
	Cwd     string `json:"cwd,omitempty"`
	Until   string `json:"until"`
}

// InboxSession is the cdx account and launcher pid of an asking session.
type InboxSession struct {
	Account string `json:"account"`
	Pid     int    `json:"pid"`
}

// Followup is what a follow-up row waits on, read from a pending source line.
type Followup struct {
	Who         string  `json:"who"`
	Expected    *string `json:"expected"`
	Due         *string `json:"due"`
	OverdueDays *int    `json:"overdue_days"`
	Since       string  `json:"since"`
	Origin      string  `json:"origin"`
	Answer      string  `json:"answer"`
	Text        string  `json:"text"`   // the whole ask; the row's Ask is one cut line
	Next        string  `json:"next"`   // what the owner does then, or empty
	Settle      bool    `json:"settle"` // hide ticks the source line
}

// Compare is the first decision of a crow-compare spec: the options and scenarios of a design review.
type Compare struct {
	Question  string          `json:"question"`
	Recommend string          `json:"recommend"`
	Rows      []string        `json:"rows"`
	Options   []CompareOption `json:"options"`
}

// CompareOption is one option of a Compare: one image per row, nil when it has none.
type CompareOption struct {
	Label  string    `json:"label"`
	Note   string    `json:"note"`
	Images []*string `json:"images"`
}

// Event is one line of missions/<id>/events.jsonl.
type Event struct {
	TS      string          `json:"ts"`
	Mission string          `json:"mission"`
	Type    string          `json:"type"`
	Actor   string          `json:"actor"`
	Data    json.RawMessage `json:"data"`
}

type CreatedData struct {
	Kind      string    `json:"kind"`
	Key       string    `json:"key"`
	Surface   string    `json:"surface"`
	Project   *string   `json:"project,omitempty"`
	Scope     *string   `json:"scope,omitempty"`
	DataClass *string   `json:"data_class,omitempty"`
	Goal      *string   `json:"goal,omitempty"`
	EndState  *string   `json:"end_state,omitempty"`
	Autonomy  *string   `json:"autonomy,omitempty"`
	Gates     *[]string `json:"gates,omitempty"`
	Budget    *Budget   `json:"budget,omitempty"`
	FileScope *[]string `json:"file_scope,omitempty"`
	Batch     *string   `json:"batch,omitempty"`
}

type StateData struct {
	From   string  `json:"from"`
	To     string  `json:"to"`
	Reason *string `json:"reason,omitempty"`
}

type RunStartData struct {
	Run          string  `json:"run"`
	Account      *string `json:"account,omitempty"`
	AccountClass string  `json:"account_class"`
	Cold         bool    `json:"cold"`
	Version      int     `json:"version"`
	ResumeOf     *string `json:"resume_of,omitempty"`
}

type RunEndData struct {
	Run   string  `json:"run"`
	Cause string  `json:"cause"`
	Exit  *int    `json:"exit,omitempty"`
	File  *string `json:"file,omitempty"`
}

type GateData struct {
	File    string `json:"file"`
	Verdict string `json:"verdict"`
}

type QuestionData struct {
	File    string   `json:"file"`
	Version int      `json:"version"`
	IDs     []string `json:"ids"`
}

type AnswerData struct {
	File    string  `json:"file"`
	Verb    string  `json:"verb"`
	Surface *string `json:"surface,omitempty"`
	Item    *string `json:"item,omitempty"`
}

// ValidationData is the data of a validation or validation_dropped event (req_037).
type ValidationData struct {
	File          string  `json:"file"`
	Version       int     `json:"version"`
	Verb          string  `json:"verb"`
	Action        string  `json:"action"`
	Target        string  `json:"target"`
	PayloadSHA256 string  `json:"payload_sha256"`
	OwnerEvent    string  `json:"owner_event"`
	PrevSHA256    string  `json:"prev_sha256"`
	Surface       string  `json:"surface"`
	DroppedBy     *string `json:"dropped_by,omitempty"`
}

type PublishData struct {
	Action       string  `json:"action"`
	Result       string  `json:"result"`
	ValidationTS string  `json:"validation_ts"`
	Detail       *string `json:"detail,omitempty"`
}

// ActionData is an owner action without a file of its own (item_147): stop or cancel a
// mission, hide an inbox row. It records where the owner acted.
type ActionData struct {
	Action  string  `json:"action"`
	Surface string  `json:"surface"`
	Item    *string `json:"item,omitempty"`
	Run     *string `json:"run,omitempty"`
	Reason  *string `json:"reason,omitempty"`
	// Position is the new queue place of a queue action (1 = next).
	Position *int `json:"position,omitempty"`
	// BudgetUSD is the budget a continue action gives the next run.
	BudgetUSD *float64 `json:"budget_usd,omitempty"`
}

// DispatchRefused is the incident cause of a queued mission the tick could not start: the
// projection keeps it as Mission.Held, never as Incident.
const DispatchRefused = "dispatch_refused"

type IncidentData struct {
	Cause  string  `json:"cause"`
	Detail *string `json:"detail,omitempty"`
}

// SteerData is an owner note for a running mission (item_495).
type SteerData struct {
	Text    string `json:"text"`
	Surface string `json:"surface"`
}

// EventTypes maps each event type to a constructor of its data struct.
var EventTypes = map[string]func() any{
	"created":            func() any { return &CreatedData{} },
	"state":              func() any { return &StateData{} },
	"run_start":          func() any { return &RunStartData{} },
	"run_end":            func() any { return &RunEndData{} },
	"gate":               func() any { return &GateData{} },
	"question":           func() any { return &QuestionData{} },
	"answer":             func() any { return &AnswerData{} },
	"validation":         func() any { return &ValidationData{} },
	"validation_dropped": func() any { return &ValidationData{} },
	"publish":            func() any { return &PublishData{} },
	"incident":           func() any { return &IncidentData{} },
	"action":             func() any { return &ActionData{} },
	"steer":              func() any { return &SteerData{} },
}

// DecodeEventData decodes the data of an event into the struct of its type.
func DecodeEventData(e Event) (any, error) {
	mk, ok := EventTypes[e.Type]
	if !ok {
		return nil, fmt.Errorf("unknown event type: %s", e.Type)
	}
	v := mk()
	if err := Decode(e.Data, v); err != nil {
		return nil, fmt.Errorf("%s data: %w", e.Type, err)
	}
	return v, nil
}
