package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"crow-core/internal/autopilot"
	"crow-core/internal/mission"
	"crow-core/internal/queue"
)

const autopilotUsage = "usage: crow-core autopilot [list|on <project>|off <project>|weight <project> <n>|plan <project> [--json]]"

// autopilotCmd lists or switches the per-project autopilot flags (item_445). Off is the default.
// plan prints what would start next and why each other Ready item waits; it starts nothing.
func autopilotCmd(home, engine string, asks mission.Env, args []string, stdout io.Writer) error {
	st := autopilot.NewStore(home)
	if len(args) > 0 && args[0] == "plan" {
		return autopilotPlan(st, autopilotDeps(home, engine, asks, nil), args[1:], stdout)
	}
	if len(args) == 3 && args[0] == "weight" {
		n, err := strconv.ParseFloat(args[2], 64)
		if err != nil {
			return errors.New(autopilotUsage)
		}
		if err := st.Weigh(args[1], n); err != nil {
			return err
		}
		fmt.Fprintf(stdout, "autopilot weight of %s is %g\n", args[1], n)
		return nil
	}
	if len(args) == 0 || args[0] == "list" {
		on, err := st.On()
		if err != nil {
			return err
		}
		if len(on) == 0 {
			fmt.Fprintln(stdout, "autopilot is off for every project")
			return nil
		}
		fmt.Fprintln(stdout, "autopilot on: "+strings.Join(on, ", "))
		return nil
	}
	if len(args) != 2 || (args[0] != "on" && args[0] != "off") {
		return errors.New(autopilotUsage)
	}
	if err := st.Set(args[1], args[0] == "on"); err != nil {
		return err
	}
	fmt.Fprintf(stdout, "autopilot %s for %s\n", args[0], args[1])
	return nil
}

// autopilotPlan prints autopilot.PlanFor for one project (item_498).
func autopilotPlan(st autopilot.Store, d autopilot.Deps, args []string, stdout io.Writer) error {
	var project string
	asJSON := false
	for _, a := range args {
		switch {
		case a == "--json":
			asJSON = true
		case project == "" && !strings.HasPrefix(a, "-"):
			project = a
		default:
			return errors.New(autopilotUsage)
		}
	}
	if project == "" {
		return errors.New(autopilotUsage)
	}
	p, err := autopilot.PlanFor(st, d, project)
	if err != nil {
		return err
	}
	if asJSON {
		return json.NewEncoder(stdout).Encode(p)
	}
	state := "off"
	if p.On {
		state = "on"
	}
	fmt.Fprintf(stdout, "autopilot %s for %s (plan only, nothing started)\n", state, project)
	if p.Next != nil {
		order := p.Next.Order
		if order == "" {
			order = "first Ready item"
		}
		fmt.Fprintf(stdout, "next: %s (%s), worktree %s\n", p.Next.Ref, order, autopilot.Worktree(p.Next.Ref))
	} else {
		fmt.Fprintln(stdout, "next: nothing startable")
	}
	for _, h := range p.Held {
		fmt.Fprintf(stdout, "held %s: %s\n", h.Ref, h.Text())
	}
	return nil
}

// autopilotDeps wires one tick to crow-ready --gate (the Ready items in gate order, with hold
// reasons) and crow-runs dispatch (the start in its own worktree: it picks the account and
// joins the launch queue). slots reads the dispatch section.
func autopilotDeps(home, engine string, asks mission.Env, slots func() (int, int, error)) autopilot.Deps {
	ready := func() ([]autopilot.Item, error) {
		out, err := exec.Command(filepath.Join(engine, "bin", "crow-ready"), "json", "--gate", "--per-project", "500", "--limit", "5000").Output()
		if err != nil {
			return nil, err
		}
		var r struct {
			Items []struct {
				Kind, Project, Ref, Title, Path, Order, Gate, Source string
				Scope                                                string
				Held, Touches                                        []string
			} `json:"items"`
		}
		if err := json.Unmarshal(out, &r); err != nil {
			return nil, err
		}
		var items []autopilot.Item
		for _, i := range r.Items {
			if i.Path == "" { // a sprint ticket
				continue
			}
			items = append(items, autopilot.Item{Project: i.Project, Ref: i.Ref, Title: i.Title, Path: i.Path,
				Held: i.Held, Order: i.Order, Gate: i.Gate, Kind: i.Kind, Source: i.Source, Scope: i.Scope, Touches: i.Touches})
		}
		return items, nil
	}
	dispatch := func(it autopilot.Item, label, prompt, worktree string) (autopilot.Result, error) {
		// --no-queue: an account that filled up since the fit check lets the matcher try the next item.
		args := []string{"--logics", it.Ref, "--worktree", worktree, "--by", queue.Auto, "--no-queue"}
		if it.Kind == "mech" {
			args = append(args, "--profile", "mech")
		}
		if it.Account != "" {
			args = append(args, "--account", it.Account)
		}
		return crowRunsDispatch(engine, it.Project, label, prompt, args...)
	}
	d := autopilot.Deps{Ready: ready, Slots: slots, Fit: crowRunsFit(engine), Sweeps: crowRunsSweeps(engine), Dispatch: dispatch, Home: home, Now: time.Now,
		PostAsk: postAutopilotAsk(asks), AskState: autopilotAskState(asks)}
	if asks.NotesDir != "" { // the owner reads the doc in the vault too
		d.DocDir = filepath.Join(asks.NotesDir, "Drafts")
	}
	return d
}

// postAutopilotAsk posts a prep doc or a live row through the Inbox asks (item_524). No session
// asked: the answer stays on the record, where the next tick reads it.
func postAutopilotAsk(env mission.Env) func(autopilot.AskDoc) (string, error) {
	return func(q autopilot.AskDoc) (string, error) {
		spec := mission.AskSpec{Title: q.Title, Summary: q.Summary, Question: q.Question, Recommend: q.Recommend,
			Attachments: q.Attach, Project: q.Project}
		for _, o := range q.Options {
			spec.Options = append(spec.Options, mission.AskOption{Label: o.Label, Description: o.Why})
		}
		if err := mission.CheckAskStandard(&spec); err != nil {
			return "", err
		}
		a, err := env.PostAsk(spec)
		return a.ID, err
	}
}

func autopilotAskState(env mission.Env) func(string) (autopilot.AskReply, error) {
	return func(id string) (autopilot.AskReply, error) {
		a, err := env.FindAsk(id)
		if errors.Is(err, mission.ErrNotFound) {
			return autopilot.AskReply{State: "dropped"}, nil // a removed ask must not stop the tick
		}
		if err != nil {
			return autopilot.AskReply{}, err
		}
		r := autopilot.AskReply{State: a.State}
		if a.Answer != nil {
			r.Text, r.Picks = a.Answer.Text, a.Answer.Picks
		}
		if a.Answered != nil {
			r.At, _ = time.Parse(time.RFC3339, *a.Answered)
		}
		return r, nil
	}
}

// autopilotRun runs the autopilot tick once per core tick. A run still going skips the next.
type autopilotRun struct {
	run  func() (autopilot.Report, error)
	busy atomic.Bool
	logf func(string, ...any)
}

func newAutopilotRun(home, engine string, asks mission.Env, slots func() (int, int, error), logf func(string, ...any)) *autopilotRun {
	st := autopilot.NewStore(home)
	deps := autopilotDeps(home, engine, asks, slots)
	return &autopilotRun{run: func() (autopilot.Report, error) { return autopilot.Tick(st, deps) }, logf: logf}
}

// kick starts a pass in the background unless one is running. done is closed when it ends.
func (a *autopilotRun) kick() (done <-chan struct{}) {
	ch := make(chan struct{})
	if !a.busy.CompareAndSwap(false, true) {
		close(ch)
		return ch
	}
	if !launching.begin("autopilot") { // a restart waits: the next tick does it
		a.busy.Store(false)
		close(ch)
		return ch
	}
	go func() {
		defer close(ch)
		defer a.busy.Store(false)
		defer launching.end("autopilot")
		rep, err := a.run()
		if err != nil {
			a.logf("autopilot: %v", err) // rep still holds what was done before it
		}
		for _, d := range rep.Started {
			a.logf("%s", d.Line())
		}
		for _, s := range rep.Skipped {
			a.logf("autopilot: skipped %s", s)
		}
	}()
	return ch
}

// crowRunsFit asks crow-runs which items an account could take now (item_527).
func crowRunsFit(engine string) func([]autopilot.Item) ([]autopilot.Fit, error) {
	type row struct {
		Project string   `json:"project"`
		Ref     string   `json:"ref"`
		Kind    string   `json:"kind,omitempty"`
		Touches []string `json:"touches,omitempty"`
		Account string   `json:"account,omitempty"`
	}
	return func(items []autopilot.Item) ([]autopilot.Fit, error) {
		var q struct {
			Items []row `json:"items"`
		}
		for _, it := range items {
			q.Items = append(q.Items, row{it.Project, it.Ref, it.Kind, it.Touches, it.Account})
		}
		in, err := json.Marshal(q)
		if err != nil {
			return nil, err
		}
		cmd := exec.Command(filepath.Join(engine, "bin", "crow-runs"), "fit")
		cmd.Stdin = bytes.NewReader(in)
		out, err := cmd.Output()
		if err != nil {
			return nil, withStderr(err)
		}
		var r struct {
			Fits []autopilot.Fit `json:"fits"`
		}
		err = json.Unmarshal(out, &r)
		return r.Fits, err
	}
}

// crowRunsDispatch starts one background run through crow-runs dispatch, which picks the
// account and joins the launch queue when it is full. extra are more dispatch flags.
func crowRunsDispatch(engine, project, label, prompt string, extra ...string) (autopilot.Result, error) {
	f, err := os.CreateTemp("", "crow-dispatch-*.md")
	if err != nil {
		return autopilot.Result{}, err
	}
	defer os.Remove(f.Name())
	_, werr := f.WriteString(prompt)
	if cerr := f.Close(); werr == nil {
		werr = cerr
	}
	if werr != nil {
		return autopilot.Result{}, werr
	}
	args := append([]string{"dispatch", project, label, "--prompt-file", f.Name(), "--json"}, extra...)
	out, err := exec.Command(filepath.Join(engine, "bin", "crow-runs"), args...).Output()
	var r struct {
		OK      bool   `json:"ok"`
		RunID   string `json:"run_id"`
		Account string `json:"account"`
		Queued  bool   `json:"queued"`
		QueueID string `json:"queue_id"`
		Error   struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	lines := strings.Split(strings.TrimSpace(string(out)), "\n")
	if jerr := json.Unmarshal([]byte(lines[len(lines)-1]), &r); jerr != nil {
		if err != nil {
			return autopilot.Result{}, withStderr(err)
		}
		return autopilot.Result{}, jerr
	}
	if !r.OK {
		return autopilot.Result{}, fmt.Errorf("dispatch refused: %w", &mission.DispatchError{Code: r.Error.Code, Message: r.Error.Message})
	}
	return autopilot.Result{RunID: r.RunID, Account: r.Account, QueueID: r.QueueID}, nil
}

// crowRunsSweeps reads the reset sweeps going now and keeps their log (item_528).
func crowRunsSweeps(engine string) func() ([]autopilot.Sweep, error) {
	return func() ([]autopilot.Sweep, error) {
		out, err := exec.Command(filepath.Join(engine, "bin", "crow-runs"), "sweeps", "--log").Output()
		if err != nil {
			return nil, withStderr(err)
		}
		var r struct {
			Sweeps []autopilot.Sweep `json:"sweeps"`
		}
		err = json.Unmarshal(out, &r)
		return r.Sweeps, err
	}
}
