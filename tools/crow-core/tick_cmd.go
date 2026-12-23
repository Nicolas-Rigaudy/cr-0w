package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"crow-core/internal/mission"
)

// crowRuns runs missions through `crow-runs` of the engine checkout.
type crowRuns struct{ bin string }

func (c crowRuns) Dispatch(d mission.Dispatch) (mission.Started, error) {
	args := []string{"dispatch", d.Project, d.Label, "--prompt-file", d.PromptFile,
		"--mission", d.Mission, "--kind", d.Kind, "--json"}
	if d.MissionKind != "" {
		args = append(args, "--mission-kind", d.MissionKind)
	}
	if d.Model != "" {
		args = append(args, "--model", d.Model)
	}
	if d.Power != "" {
		args = append(args, "--power", d.Power)
	}
	if d.Permission != "" {
		args = append(args, "--permission", d.Permission)
	}
	if d.Worktree != "" {
		args = append(args, "--worktree", d.Worktree)
	}
	if d.Scope != "" {
		args = append(args, "--scope", d.Scope)
	}
	if d.WriteDir != "" {
		args = append(args, "--write-dir", d.WriteDir)
	}
	if d.Notes && d.WriteDir != "" {
		args = append(args, "--notes")
	}
	if d.BudgetUSD > 0 {
		args = append(args, "--budget", strconv.FormatFloat(d.BudgetUSD, 'f', -1, 64))
	}
	if d.ContinueRun != "" {
		args = append(args, "--continue-run", d.ContinueRun)
	}
	if d.Resumes != "" {
		args = append(args, "--resumes", d.Resumes)
	}
	if d.OverCap {
		args = append(args, "--over-cap")
	}
	if d.TimeoutMin > 0 {
		args = append(args, "--timeout-min", strconv.Itoa(d.TimeoutMin))
	}
	return c.dispatch(args)
}

// dispatch runs a crow-runs dispatch and reads its JSON answer.
func (c crowRuns) dispatch(args []string) (mission.Started, error) {
	var stdout, stderr bytes.Buffer
	cmd := exec.Command(c.bin, args...)
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	runErr := cmd.Run()
	var res struct {
		OK      bool   `json:"ok"`
		RunID   string `json:"run_id"`
		Account string `json:"account"`
		Error   *struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.Unmarshal(lastLine(stdout.Bytes()), &res); err != nil {
		// Early refusals (no allowed account, unknown project) print plain text.
		msg := strings.TrimSpace(stderr.String() + " " + stdout.String())
		if msg == "" && runErr != nil {
			msg = runErr.Error()
		}
		return mission.Started{}, &mission.DispatchError{Code: "dispatch_failed", Message: msg}
	}
	if !res.OK || res.RunID == "" {
		de := &mission.DispatchError{Code: "dispatch_failed", Message: strings.TrimSpace(stderr.String())}
		if res.Error != nil {
			de.Code, de.Message = res.Error.Code, res.Error.Message
		}
		return mission.Started{}, de
	}
	return mission.Started{RunID: res.RunID, Account: res.Account}, nil
}

func (c crowRuns) State(run string) (mission.RunState, error) {
	out, err := exec.Command(c.bin, "state", run).Output()
	if err != nil {
		if ee, ok := err.(*exec.ExitError); ok {
			return mission.RunState{}, fmt.Errorf("crow-runs state: %v: %s", err, strings.TrimSpace(string(ee.Stderr)))
		}
		return mission.RunState{}, fmt.Errorf("crow-runs state: %w", err)
	}
	var st mission.RunState
	if err := json.Unmarshal(lastLine(out), &st); err != nil {
		return st, fmt.Errorf("crow-runs state: %w", err)
	}
	return st, nil
}

func lastLine(b []byte) []byte {
	b = bytes.TrimSpace(b)
	if i := bytes.LastIndexByte(b, '\n'); i >= 0 {
		return b[i+1:]
	}
	return b
}

// Run slots (item_526): crow-runs checks the slots of the account a run lands on, the tick only
// needs their sum. slotsKeep is how long a reading serves, defaultSlots what an engine without one gets.
const (
	slotsKeep    = time.Minute
	slotsTimeout = 20 * time.Second
	defaultSlots = 2
)

// runSlots reads the run slots of every account together (`crow-accounts slots`), at most once per
// slotsKeep. A failed read keeps the last figure.
func runSlots(engine string, now func() time.Time) func() int {
	var (
		mu   sync.Mutex
		at   time.Time
		last = defaultSlots
	)
	return func() int {
		mu.Lock()
		defer mu.Unlock()
		if t := now(); at.IsZero() || t.Sub(at) >= slotsKeep {
			at = t
			ctx, cancel := context.WithTimeout(context.Background(), slotsTimeout)
			defer cancel()
			out, err := exec.CommandContext(ctx, filepath.Join(engine, "bin", "crow-accounts"), "slots").Output()
			var got struct {
				Max *int `json:"max"`
			}
			if err == nil && json.Unmarshal(lastLine(out), &got) == nil && got.Max != nil {
				last = *got.Max
			}
		}
		return last
	}
}

// tickCmd runs `tick [--json]`: one pass, no model call.
func tickCmd(env mission.Env, engine string, args []string, stdout io.Writer) error {
	fs := flag.NewFlagSet("tick", flag.ContinueOnError)
	asJSON := fs.Bool("json", false, "print JSON")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if engine == "" {
		return fmt.Errorf("tick: no engine checkout (CROW_ENGINE) to find crow-runs")
	}
	unlock, err := tickLock(env)
	if err != nil {
		return fmt.Errorf("tick: %w", err)
	}
	defer unlock()
	rep, err := env.Tick(crowRuns{bin: filepath.Join(engine, "bin", "crow-runs")}, runSlots(engine, time.Now)())
	if err != nil {
		return err
	}
	if *asJSON {
		return printJSON(stdout, rep)
	}
	for _, g := range []struct {
		name  string
		lines []mission.TickLine
	}{{"finished", rep.Finished}, {"started", rep.Started}, {"held", rep.Held}} {
		for _, l := range g.lines {
			fmt.Fprintf(stdout, "%-8s %s %s %s %s\n", g.name, l.Mission, l.State, l.Run, l.Detail)
		}
	}
	if len(rep.Finished)+len(rep.Started)+len(rep.Held) == 0 {
		fmt.Fprintln(stdout, "nothing to do")
	}
	return nil
}
