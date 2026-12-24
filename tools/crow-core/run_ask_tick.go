package main

import (
	"context"
	"errors"
	"fmt"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"time"

	"crow-core/internal/land"
	"crow-core/internal/mission"
)

// recordTimeout bounds one logics-manager call.
const recordTimeout = 30 * time.Second

// runAskRun keeps the questions of ended runs going, once per tick (item_553): it files the open
// ones as asks, starts the fresh run an answer asked for and writes each answer on its item.
// A pass still running skips the next one.
type runAskRun struct {
	locked func(func(mission.Env) error) error
	launch func(a mission.Ask, prompt, cwd string) (mission.Started, error)
	record func(a mission.Ask) error
	runs   func() ([]land.Run, error) // finished runs: the worktree that holds a run's unlanded commits
	busy   atomic.Bool
	logf   func(string, ...any)
}

// pass runs one round. Launches and item writes run outside the server lock.
func (r *runAskRun) pass() error {
	var jobs []mission.StartJob
	err := r.locked(func(env mission.Env) error {
		filed, ferr := env.FileRunQuestions()
		for _, a := range filed {
			r.logf("run ask: %s filed for run %s", a.ID, a.From.Run)
		}
		return ferr
	})
	// The answer goes on its item before the fresh run starts: that run builds on a commit that has the row.
	var env mission.Env
	err = errors.Join(err, r.locked(func(e mission.Env) error { env = e; return nil }))
	rerr := env.RecordAnswers(r.record)
	err = errors.Join(err, rerr)
	if errors.Is(rerr, mission.ErrLater) {
		return err
	}
	if launching.begin("run asks") { // a restart waits for a launch: the next core claims the rest
		defer launching.end("run asks")
		err = errors.Join(err, r.locked(func(env mission.Env) (cerr error) {
			jobs, cerr = env.ClaimStarts()
			return cerr
		}))
		for _, j := range jobs {
			st, lerr := r.launch(j.Ask, j.Prompt, r.worktree(j.Ask.From.Run))
			r.logf("run ask: %s starts a fresh run: %s %v", j.Ask.ID, st.RunID, lerr)
			err = errors.Join(err, r.locked(func(env mission.Env) error { return env.SettleStart(j.Ask.ID, st, lerr) }))
		}
	}
	return err
}

// worktree is where the ended run left commits off main, empty when none: the fresh run builds on them.
func (r *runAskRun) worktree(run string) string {
	rows, err := r.runs()
	if err != nil {
		return ""
	}
	for _, f := range rows {
		if f.RunID == run && f.Unlanded > 0 && strings.Contains(f.Cwd, ".wt/") {
			return f.Cwd
		}
	}
	return ""
}

func (r *runAskRun) kick() (done <-chan struct{}) {
	ch := make(chan struct{})
	if !r.busy.CompareAndSwap(false, true) {
		close(ch)
		return ch
	}
	go func() {
		defer close(ch)
		defer r.busy.Store(false)
		if err := r.pass(); err != nil {
			r.logf("run ask: %v", err)
		}
	}()
	return ch
}

// askRunArgs is the crow-runs dispatch of an answer. No --force: owner-only actions stay refused.
// No queue: a refusal for lack of room is tried again at the next tick.
func askRunArgs(a mission.Ask, prompt, cwd string) []string {
	args := []string{"dispatch", a.Project, a.Start.Label, "--prompt-file", prompt, "--by", "auto", "--no-queue", "--json"}
	if a.From.Item != "" {
		args = append(args, "--logics", a.From.Item)
	}
	if cwd != "" {
		args = append(args, "--cwd", cwd)
	}
	return args
}

func launchAskRun(engine string) func(mission.Ask, string, string) (mission.Started, error) {
	return func(a mission.Ask, prompt, cwd string) (mission.Started, error) {
		return crowRuns{bin: filepath.Join(engine, "bin", "crow-runs")}.dispatch(askRunArgs(a, prompt, cwd))
	}
}

// askRecordArgs writes the answer as an Executions row.
func askRecordArgs(a mission.Ask) []string {
	note := "Owner's answer: " + a.Answer.Text
	if a.Start != nil {
		note += " (starts a fresh run)"
	}
	return []string{"flow", "record-run", a.From.Item, "--runner", "inbox", "--run-id", "ask-" + a.ID, "--state", "closed",
		"--title", cell(a.Title), "--notes", cell(note)}
}

// cell keeps a text inside one Markdown table cell.
func cell(s string) string {
	return strings.ReplaceAll(strings.Join(strings.Fields(s), " "), "|", "/")
}

// recordAskAnswer runs logics-manager where land.Record says and has it commit the row.
func recordAskAnswer(projects func() ([]land.Project, error), runs func() ([]land.Run, error)) func(mission.Ask) error {
	return func(a mission.Ask) error {
		ps, err := projects()
		if err != nil {
			return fmt.Errorf("%w: %w", mission.ErrLater, err)
		}
		i := slices.IndexFunc(ps, func(p land.Project) bool { return p.Name == a.Project })
		if i < 0 {
			return fmt.Errorf("project %q is not registered", a.Project)
		}
		rows, err := runs()
		if err != nil { // on main, the row would conflict with the run's branch
			return fmt.Errorf("%w: %w", mission.ErrLater, err)
		}
		var run land.Run
		if j := slices.IndexFunc(rows, func(r land.Run) bool { return r.RunID == a.From.Run }); j >= 0 {
			run = rows[j]
		}
		err = land.Record(ps[i], run, a.From.Item, func(cwd string) error {
			ctx, cancel := context.WithTimeout(context.Background(), recordTimeout)
			defer cancel()
			cmd := exec.CommandContext(ctx, "logics-manager", askRecordArgs(a)...)
			cmd.Dir = cwd
			if out, err := cmd.CombinedOutput(); err != nil {
				return fmt.Errorf("logics-manager: %v: %s", err, strings.TrimSpace(string(out)))
			}
			return nil
		})
		if errors.Is(err, land.ErrBusy) {
			return fmt.Errorf("%w: %w", mission.ErrLater, err)
		}
		return err
	}
}
