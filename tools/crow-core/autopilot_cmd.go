package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"

	"crow-core/internal/autopilot"
)

const autopilotUsage = "usage: crow-core autopilot [list|on <project>|off <project>] [--json]"

// autopilotCmd lists or switches the per-project autopilot flags (item_445). Off is the default.
func autopilotCmd(home string, args []string, stdout io.Writer) error {
	st := autopilot.NewStore(home)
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

// notesOf is the text under the "# Notes" heading of a backlog item.
func notesOf(path string) string {
	b, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	_, after, ok := strings.Cut(string(b), "\n# Notes")
	if !ok {
		return ""
	}
	return after
}

// autopilotDeps wires one tick to crow-ready (the Ready items) and crow-runs dispatch (the
// start: it picks the account and joins the launch queue). slots reads the dispatch section.
func autopilotDeps(home, engine string, slots func() (int, int, error)) autopilot.Deps {
	ready := func() ([]autopilot.Item, error) {
		out, err := exec.Command(filepath.Join(engine, "bin", "crow-ready"), "json", "--per-project", "50", "--limit", "500").Output()
		if err != nil {
			return nil, err
		}
		var r struct {
			Items []struct {
				Kind, Project, Ref, Title, Path string
			} `json:"items"`
		}
		if err := json.Unmarshal(out, &r); err != nil {
			return nil, err
		}
		var items []autopilot.Item
		for _, i := range r.Items {
			if i.Kind == "ticket" || i.Path == "" {
				continue
			}
			items = append(items, autopilot.Item{Project: i.Project, Ref: i.Ref, Title: i.Title, Path: i.Path})
		}
		return items, nil
	}
	dispatch := func(project, label, prompt, logics string) (autopilot.Result, error) {
		return crowRunsDispatch(engine, project, label, prompt, "--logics", logics)
	}
	return autopilot.Deps{Ready: ready, Slots: slots, Dispatch: dispatch, Notes: notesOf, Home: home, Now: time.Now}
}

// autopilotRun runs the autopilot tick once per core tick. A run still going skips the next.
type autopilotRun struct {
	run  func() (autopilot.Report, error)
	busy atomic.Bool
	logf func(string, ...any)
}

func newAutopilotRun(home, engine string, slots func() (int, int, error), logf func(string, ...any)) *autopilotRun {
	st := autopilot.NewStore(home)
	deps := autopilotDeps(home, engine, slots)
	return &autopilotRun{run: func() (autopilot.Report, error) { return autopilot.Tick(st, deps) }, logf: logf}
}

func (a *autopilotRun) kick() {
	if !a.busy.CompareAndSwap(false, true) {
		return
	}
	go func() {
		defer a.busy.Store(false)
		rep, err := a.run()
		if err != nil {
			a.logf("autopilot: %v", err)
			return
		}
		for _, d := range rep.Started {
			a.logf("%s", d.Line())
		}
		for _, s := range rep.Skipped {
			a.logf("autopilot: skipped %s", s)
		}
	}()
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
			Message string `json:"message"`
		} `json:"error"`
	}
	lines := strings.Split(strings.TrimSpace(string(out)), "\n")
	if jerr := json.Unmarshal([]byte(lines[len(lines)-1]), &r); jerr != nil {
		if err != nil {
			return autopilot.Result{}, err
		}
		return autopilot.Result{}, jerr
	}
	if !r.OK {
		return autopilot.Result{}, fmt.Errorf("dispatch refused: %s", r.Error.Message)
	}
	return autopilot.Result{RunID: r.RunID, Account: r.Account, QueueID: r.QueueID}, nil
}
