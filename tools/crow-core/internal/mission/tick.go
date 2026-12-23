package mission

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"crow-core/contract"
	"crow-core/internal/brief"
)

// LivePhase is the highest kind phase the tick starts (README phases: 1 = design, plan,
// research and review; 2 = review-fix and write; 3 = build and repair).
const LivePhase = 1

// NewLive creates a mission the tick starts. A kind above LivePhase is refused before
// anything is written. Linked missions (Ensure) use New: the tick never runs them.
func (env Env) NewLive(s Spec) (contract.Mission, error) {
	if k, err := env.Kinds(s.Kind); err == nil && k != nil && k.Phase > LivePhase {
		return contract.Mission{}, failf(ErrInvalid, "kind %s is phase %d; not started by the tick yet", k.Name, k.Phase)
	}
	return env.New(s)
}

// Dispatch is one `crow-runs dispatch` call for a mission run.
type Dispatch struct {
	Mission, Project, Label, PromptFile string
	Kind                                string // crow-runs run kind: task or review
	MissionKind                         string // the mission kind name: crow-runs takes its tools and preamble from share/kinds (item_490)
	Model, Power                        string
	Permission                          string // "review" for a plan-mode run, else empty
	WriteDir                            string // the mission folder: the run may edit only there besides its kind's rights
	Notes                               bool   // the run may also write in the vault crow folder (read-only kinds that write a document)
	BudgetUSD                           float64
	TimeoutMin                          int
	ContinueRun                         string // cdx --continue-run of this run (same account and sandbox)
	OverCap                             bool   // the owner started it now: past the soft limits of crow-runs
	Resumes                             string // a cold run that resumes this run (crow-runs ledger chain)
	Worktree                            string // run in <repo>.wt/<Worktree> on branch mission/<Worktree> (kinds with worktree: true)
	Scope                               string // crow-runs --scope: the mission scope as an account-pick scope (item_473)
}

// PickScope is the crow account-pick scope of a mission scope: crow is the hub, others pass.
func PickScope(scope string) string {
	if scope == "crow" {
		return "hub"
	}
	return scope
}

// MissionScope is the mission scope of a pick scope a start names (hub is crow); empty stays empty.
func MissionScope(scope string) string {
	if scope == "hub" {
		return "crow"
	}
	return scope
}

// Started is what crow-runs reports for a dispatched run.
type Started struct {
	RunID, Account string
}

// DispatchError is a dispatch crow-runs refused; nothing started.
type DispatchError struct {
	Code, Message string
}

func (e *DispatchError) Error() string { return e.Code + ": " + e.Message }

// RunState is what `crow-runs state` reports of a run.
type RunState struct {
	RunID    string  `json:"run_id"`
	Ended    bool    `json:"ended"`
	State    string  `json:"state"` // done, stopped, budget, stuck, limit, failed
	ExitCode *int    `json:"exit_code"`
	Policy   *Policy `json:"policy"`
	// CostUSD and BudgetUSD come with a budget end: the spend and the budget it crossed.
	CostUSD   *float64 `json:"cost_usd"`
	BudgetUSD *float64 `json:"budget_usd"`
}

// Policy is the item_115 choice for a run cut by a usage limit.
type Policy struct {
	Choice string `json:"choice"` // wait or move
	Reason string `json:"reason"`
}

// Runner starts runs and reads their end. The engine's crow-runs implements it.
type Runner interface {
	Dispatch(Dispatch) (Started, error)
	State(run string) (RunState, error)
}

// TickReport is what one tick did, mission by mission.
type TickReport struct {
	Finished []TickLine `json:"finished"`
	Started  []TickLine `json:"started"`
	Held     []TickLine `json:"held"`
}

// TickLine is one mission the tick touched or left.
type TickLine struct {
	Mission string `json:"mission"`
	Run     string `json:"run,omitempty"`
	State   string `json:"state"`
	Detail  string `json:"detail,omitempty"`
}

// causes maps a crow-runs end state to a run_end cause.
var causes = map[string]string{
	"done": "done", "limit": "usage_limit", "budget": "budget",
	"stuck": "timeout", "stopped": "stopped", "failed": "error",
}

// Tick finishes the mission runs that ended, then admits queued missions in queue order
// (started-now ones first, then by position, then oldest first) while fewer than maxRuns
// missions run. A mission the owner started now runs past the cap. A dispatch crow-runs refuses leaves the mission
// queued and ends admission for this tick.
func (env Env) Tick(r Runner, maxRuns int) (TickReport, error) {
	rep := TickReport{Finished: []TickLine{}, Started: []TickLine{}, Held: []TickLine{}}
	ms, err := env.List()
	if err != nil {
		return rep, err
	}
	running := 0
	for _, m := range ms {
		if m.State != "running" {
			continue
		}
		line, live, err := env.finish(r, m)
		if err != nil {
			return rep, err
		}
		if live {
			running++
		} else if line != nil {
			rep.Finished = append(rep.Finished, *line)
		}
	}
	queued := slices.DeleteFunc(slices.Clone(ms), func(m contract.Mission) bool { return m.State != "queued" })
	slices.SortStableFunc(queued, func(a, b contract.Mission) int {
		if a.OverCap != b.OverCap { // started now by the owner: ahead of the queue
			if a.OverCap {
				return -1
			}
			return 1
		}
		return contract.QueueCompare(a, b)
	})
	full := ""
	for _, m := range queued {
		k, err := env.Kinds(m.Kind)
		if err != nil || k == nil {
			rep.Held = append(rep.Held, TickLine{Mission: m.ID, State: m.State, Detail: fmt.Sprintf("kind %s: %v", m.Kind, err)})
			continue
		}
		if k.Phase > LivePhase {
			rep.Held = append(rep.Held, TickLine{Mission: m.ID, State: m.State,
				Detail: fmt.Sprintf("kind %s is phase %d; the live phase is %d", k.Name, k.Phase, LivePhase)})
			continue
		}
		resuming := len(m.Runs) > 0
		if resuming {
			line, err := env.beforeResume(m)
			if err != nil {
				return rep, err
			}
			if line != nil {
				rep.Finished = append(rep.Finished, *line)
				continue
			}
		}
		overCap := false
		if m.OverCap && running >= maxRuns {
			overCap = true // the owner asked for it: past the cap, never held by it
		} else {
			if full == "" && running >= maxRuns {
				full = fmt.Sprintf("%d of %d runs busy", running, maxRuns)
			}
			if full != "" {
				rep.Held = append(rep.Held, TickLine{Mission: m.ID, State: m.State, Detail: full})
				continue
			}
		}
		var line *TickLine
		if resuming {
			// A run cut by the usage limit resumes on another account or after the reset:
			// its session does not carry over, so it starts cold from the brief.
			prev := lastRun(m)
			cold := prev != nil && prev.Cause != nil && *prev.Cause == "usage_limit"
			line, err = env.resume(r, m, k, cold, overCap)
		} else {
			line, err = env.start(r, m, k, overCap)
		}
		var de *DispatchError
		if errors.As(err, &de) || (err != nil && line == nil) {
			why := "dispatch refused: " + err.Error()
			if !overCap {
				full = why
			}
			if m.Held != err.Error() {
				// Kept on the record (Mission.Held) for Nest and `crow mission show`; once per new reason.
				detail := err.Error()
				ts := env.Now().Format(time.RFC3339)
				if aerr := env.append(m.ID, "core", "incident", ts, contract.IncidentData{Cause: contract.DispatchRefused, Detail: &detail}); aerr != nil {
					return rep, aerr
				}
			}
			rep.Held = append(rep.Held, TickLine{Mission: m.ID, State: m.State, Detail: why})
			continue
		}
		if err != nil {
			return rep, err
		}
		running++
		rep.Started = append(rep.Started, *line)
	}
	return rep, nil
}

// dispatchFor turns a kind into crow-runs flags. A read-only or review permission runs as
// a crow-runs review run: its allowlist keeps the project read only. Every other kind runs
// as a build run. Both may write in the mission folder dir (version file, outbox), so none
// runs in plan mode, which refuses every edit.
func dispatchFor(m contract.Mission, k *contract.Kind, dir, label, prompt string, notes bool) Dispatch {
	d := Dispatch{
		Mission: m.ID, Project: m.Project, Label: label, PromptFile: prompt, Kind: "build", MissionKind: k.Name, WriteDir: dir,
		Model: k.Account.Model, Power: k.Effort, BudgetUSD: m.RunBudget(), TimeoutMin: m.Budget.TimeMin,
		Scope: PickScope(m.Scope),
	}
	if k.Permission != nil && (*k.Permission == "read-only" || *k.Permission == "review") {
		d.Kind = "review"
	}
	// A read-only kind (research, write) writes the owner's document straight to the vault crow folder.
	// Workspace-write kinds already run free with that folder among their write roots; review stays read only.
	// Without a vault crow folder (notes false) the run gets no --notes: crow-runs would refuse it.
	if notes && k.Permission != nil && *k.Permission == "read-only" {
		d.Notes = true
	}
	if k.Worktree != nil && *k.Worktree {
		d.Worktree = m.ID // the brief names <repo>.wt/<mission id>: the run starts there, not in the main checkout
	}
	return d
}

// start writes the brief, dispatches the run, then records running and run_start. A nil
// line with an error means nothing started. overCap says the pool was full, for the report;
// the dispatch passes the soft limits for every mission started now, whose scope can reach
// fewer slots than the pool counts.
func (env Env) start(r Runner, m contract.Mission, k *contract.Kind, overCap bool) (*TickLine, error) {
	// Held until the notes are marked: the hook of the new run shows none twice.
	unlock, err := brief.LockSteer(env.dir(m.ID))
	if err != nil {
		return nil, err
	}
	defer unlock()
	dir, in, err := env.Brief(m.ID)
	if err != nil {
		return nil, err
	}
	if err := brief.Write(dir, in); err != nil {
		return nil, err
	}
	label := in.Key
	if label == "" {
		label = brief.Key(m)
	}
	d := dispatchFor(m, k, dir, label, filepath.Join(dir, "brief.md"), env.NotesDir != "")
	d.OverCap = m.OverCap
	s, err := r.Dispatch(d)
	if err != nil {
		return nil, err
	}
	markErr := markSteer(dir, in.Steer)
	ts := env.Now().Format(time.RFC3339)
	if err := env.append(m.ID, "core", "state", ts, contract.StateData{From: "queued", To: "running"}); err != nil {
		return &TickLine{Mission: m.ID, Run: s.RunID}, err
	}
	sd := contract.RunStartData{Run: s.RunID, AccountClass: m.Scope, Cold: true, Version: m.Version + 1}
	if s.Account != "" {
		sd.Account = &s.Account
	}
	if err := env.append(m.ID, "core", "run_start", ts, sd); err != nil {
		return &TickLine{Mission: m.ID, Run: s.RunID}, err
	}
	return &TickLine{Mission: m.ID, Run: s.RunID, State: "running", Detail: "on " + s.Account + overCapNote(overCap)}, markErr
}

func overCapNote(over bool) string {
	if over {
		return ", over cap"
	}
	return ""
}

// finish records the end of the live run of a running mission. live is true while the
// run goes on.
func (env Env) finish(r Runner, m contract.Mission) (line *TickLine, live bool, err error) {
	var run *contract.Run
	for i := range m.Runs {
		if m.Runs[i].Ended == nil {
			run = &m.Runs[i]
		}
	}
	if run == nil {
		return nil, false, nil // a running mission without a live run is item_135's to resume
	}
	st, err := r.State(run.Run)
	if err != nil {
		return nil, false, fmt.Errorf("%s: run %s: %w", m.ID, run.Run, err)
	}
	if !st.Ended {
		return nil, true, nil
	}
	cause, ok := causes[st.State]
	if !ok {
		cause = "error"
	}
	ts := env.Now().Format(time.RFC3339)
	end := contract.RunEndData{Run: run.Run, Cause: cause, Exit: st.ExitCode}
	move := func(to, reason string) error {
		sd := contract.StateData{From: "running", To: to}
		if reason != "" {
			sd.Reason = &reason
		}
		return env.append(m.ID, "core", "state", ts, sd)
	}
	incident := func(c, detail string) error {
		return env.append(m.ID, "core", "incident", ts, contract.IncidentData{Cause: c, Detail: &detail})
	}
	out := &TickLine{Mission: m.ID, Run: run.Run}

	// A run that wrote its report and then crossed its budget is not a cut one (item_486):
	// its report is taken like the one of a done run.
	delivered := cause == "budget" && env.delivered(m.ID, run.Version)
	if cause == "usage_limit" || (cause == "budget" && !delivered) {
		// Parked for item_135: it resumes on the next allowed account or after the reset.
		// A budget cut waits for the owner: Continue or Cancel (item_486).
		detail := "run " + run.Run + " cut by " + cause
		if st.Policy != nil {
			detail += "; policy " + st.Policy.Choice + ": " + st.Policy.Reason
		}
		if err := env.append(m.ID, "core", "run_end", ts, end); err != nil {
			return nil, false, err
		}
		if err := incident(cause, detail); err != nil {
			return nil, false, err
		}
		out.State, out.Detail = "waiting", detail
		return out, false, move("waiting", "parked: "+cause)
	}

	dir := filepath.Join(env.Store.Root(), m.ID)
	var caps Caps
	if k, err := env.Kinds(m.Kind); err == nil {
		caps = capsOf(k)
	} else {
		caps = capsOf(nil)
	}
	dropped := func(paths []string) error {
		_, drops := Ingest(dir, paths, caps)
		for _, d := range drops {
			if err := incident(d.Cause, d.Detail); err != nil {
				return err
			}
		}
		return nil
	}

	// A questions file ends the turn: park the mission, the fold puts the questions in
	// the inbox. A bad file is noted and the turn ends as if it were absent.
	q, asked, bad := readQuestions(dir, m.ID, run.Version)
	endRun := func() error {
		if err := env.append(m.ID, "core", "run_end", ts, end); err != nil {
			return err
		}
		if delivered {
			if err := incident(contract.OverBudget, overBudgetText(st, m)); err != nil {
				return err
			}
		}
		if bad != "" {
			return incident("bad_questions", bad)
		}
		return nil
	}
	if asked {
		if err := endRun(); err != nil {
			return nil, false, err
		}
		if err := dropped(previews(q)); err != nil {
			return nil, false, err
		}
		ids := make([]string, len(q.Questions))
		for i, x := range q.Questions {
			ids[i] = x.ID
		}
		qd := contract.QuestionData{File: QuestionsFile, Version: q.Version, IDs: ids}
		if err := env.append(m.ID, "run", "question", ts, qd); err != nil {
			return nil, false, err
		}
		out.State, out.Detail = "waiting", fmt.Sprintf("%d question(s): %s", len(ids), strings.Join(ids, " "))
		return out, false, move("waiting", "parked: questions")
	}

	vr := readVersion(dir, m.ID, run.Version)
	file, cb, why := vr.File, vr.Block, vr.Why
	if cb != nil && len(vr.Slips) > 0 {
		if err := incident(ContractSlip, file+": "+strings.Join(vr.Slips, "; ")); err != nil {
			return nil, false, err
		}
	}
	if cb == nil && len(vr.Bad) > 0 {
		// A report that does not parse is still the run's work: park it with the error
		// and its files, so the owner can read it and answer (item_461).
		detail := fmt.Sprintf("%s did not parse: %s. Files: %s", strings.Join(vr.Bad, ", "), why,
			strings.Join(missionFiles(dir), ", "))
		if err := endRun(); err != nil {
			return nil, false, err
		}
		if err := incident(ReportParse, detail); err != nil {
			return nil, false, err
		}
		out.State, out.Detail = "waiting", detail
		return out, false, move("waiting", "parked: report did not parse")
	}
	if cb != nil {
		if err := Coverage(dir, m.ID, run.Version, cb); err != nil {
			miss := file + ": " + err.Error()
			retried, rerr := env.responsesMissed(m.ID, run.Version)
			if rerr != nil {
				return nil, false, rerr
			}
			if !retried {
				// A missing response is a slip of the run, not a dead end: send the
				// version back once with the error (item_291).
				if err := endRun(); err != nil {
					return nil, false, err
				}
				if err := incident(ResponsesMiss, miss); err != nil {
					return nil, false, err
				}
				if err := move("failed", "responses miss"); err != nil {
					return nil, false, err
				}
				reason := "resume once: responses miss"
				if err := env.append(m.ID, "core", "state", ts, contract.StateData{From: "failed", To: "queued", Reason: &reason}); err != nil {
					return nil, false, err
				}
				out.State, out.Detail = "queued", miss+"; resumes once with the error"
				return out, false, nil
			}
			file, cb, why = "", nil, miss
		}
	}
	if cb == nil {
		detail := fmt.Sprintf("run %s ended %s (exit %s): %s", run.Run, cause, exitText(st.ExitCode), why)
		if err := endRun(); err != nil {
			return nil, false, err
		}
		if err := incident("no_version_file", detail); err != nil {
			return nil, false, err
		}
		out.State, out.Detail = "failed", detail
		return out, false, move("failed", "no version file")
	}
	end.File = &file
	if err := endRun(); err != nil {
		return nil, false, err
	}
	if err := dropped(artifactPaths(cb)); err != nil {
		return nil, false, err
	}
	if err := env.append(m.ID, "core", "gate", ts, contract.GateData{File: file, Verdict: cb.Verdict}); err != nil {
		return nil, false, err
	}
	out.Detail = file + " " + cb.Verdict
	if len(m.Gates) == 0 && m.Autonomy == "auto" && cb.Verdict == "ready" {
		out.State = "done"
		return out, false, move("done", "straight-through")
	}
	out.State = "review"
	return out, false, move("review", "")
}

// delivered says whether version n of a mission has a file that passes the contract check.
func (env Env) delivered(id string, n int) bool {
	dir := filepath.Join(env.Store.Root(), id)
	cb := readVersion(dir, id, n).Block
	return cb != nil && Coverage(dir, id, n, cb) == nil
}

// overBudgetText is the label Desk, Ops and the run detail show: "over budget $5.02 of $5".
// A run with no known spend names the budget alone.
func overBudgetText(st RunState, m contract.Mission) string {
	budget := m.RunBudget()
	if st.BudgetUSD != nil && *st.BudgetUSD > 0 {
		budget = *st.BudgetUSD
	}
	return contract.OverBudgetText(st.CostUSD, budget)
}

func exitText(p *int) string {
	if p == nil {
		return "unknown"
	}
	return strconv.Itoa(*p)
}

// versionFile finds the plan, report or mockup file of version n in dir and checks its
// crow block names the mission and the version. It returns why when none is valid.
func versionFile(dir, id string, n int) (string, *contract.CrowBlock, string) {
	v := readVersion(dir, id, n)
	return v.File, v.Block, v.Why
}

// versionRead is what readVersion found for one version.
type versionRead struct {
	File  string              // the valid version file, or ""
	Block *contract.CrowBlock // its block, or nil
	Slips []string            // shapes the parse fixed (contract.ParseCrowBlockWarn)
	Why   string              // why no file is valid
	Bad   []string            // version files present that did not parse
}

func readVersion(dir, id string, n int) versionRead {
	var v versionRead
	var why []string
	for _, src := range []string{"report", "plan", "mockup"} {
		name := fmt.Sprintf("%s.v%d.md", src, n)
		b, err := os.ReadFile(filepath.Join(dir, name))
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			why = append(why, name+": "+err.Error())
			continue
		}
		cb, slips, err := contract.ParseCrowBlockWarn(b)
		switch {
		case err != nil:
			why = append(why, name+": "+err.Error())
			v.Bad = append(v.Bad, name)
		case cb.Mission != id:
			why = append(why, fmt.Sprintf("%s: crow block names mission %s", name, cb.Mission))
		case cb.Version != n:
			why = append(why, fmt.Sprintf("%s: crow block says version %d", name, cb.Version))
		default:
			v.File, v.Block, v.Slips, v.Bad = name, cb, slips, nil
			return v
		}
	}
	if len(why) == 0 {
		v.Why = fmt.Sprintf("no plan, report or mockup v%d", n)
	} else {
		v.Why = strings.Join(why, "; ")
	}
	return v
}

// missionFiles lists the version files and outbox files of a mission folder, for an
// incident that keeps the work in view.
func missionFiles(dir string) []string {
	var out []string
	if es, err := os.ReadDir(dir); err == nil {
		for _, e := range es {
			if _, _, ok := strings.Cut(e.Name(), ".v"); ok && strings.HasSuffix(e.Name(), ".md") && !e.IsDir() {
				out = append(out, e.Name())
			}
		}
	}
	if es, err := os.ReadDir(filepath.Join(dir, "outbox")); err == nil {
		for _, e := range es {
			if !e.IsDir() {
				out = append(out, "outbox/"+e.Name())
			}
		}
	}
	return out
}
