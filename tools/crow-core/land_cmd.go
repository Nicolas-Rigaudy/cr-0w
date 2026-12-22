package main

import (
	"errors"
	"fmt"
	"io"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"

	"crow-core/internal/land"
)

const landUsage = "usage: crow-core land [list|on <project>|off <project>]"

// landCmd lists or switches the per-project land flags (item_275). Off is the default.
func landCmd(home string, args []string, stdout io.Writer) error {
	st := land.NewStore(home)
	if len(args) == 0 || args[0] == "list" {
		on, err := st.On()
		if err != nil {
			return err
		}
		if len(on) == 0 {
			fmt.Fprintln(stdout, "landing is off for every project")
			return nil
		}
		fmt.Fprintln(stdout, "landing on: "+strings.Join(on, ", "))
		return nil
	}
	if len(args) != 2 || (args[0] != "on" && args[0] != "off") {
		return errors.New(landUsage)
	}
	if err := st.Set(args[1], args[0] == "on"); err != nil {
		return err
	}
	fmt.Fprintf(stdout, "landing %s for %s\n", args[0], args[1])
	return nil
}

// landDeps wires a land tick to the dispatch section (finished runs), the registry and the
// engine's check scripts. Both checks run as plain processes: no Claude, no prompt.
func landDeps(engine string, finished func() ([]land.Run, error), projects func() ([]land.Project, error)) land.Deps {
	check := func(cwd string) (string, error) {
		c := exec.Command(filepath.Join(engine, "bin", "crow-check"), "--root", cwd)
		c.Dir = cwd
		out, err := c.CombinedOutput()
		return failLine(string(out)), err
	}
	prepush := func(cwd, stdin string) (string, error) {
		c := exec.Command(filepath.Join(engine, "bin", "crow-prepush-check"))
		c.Dir = cwd
		c.Stdin = strings.NewReader(stdin)
		out, err := c.CombinedOutput()
		return strings.TrimSpace(string(out)), err
	}
	return land.Deps{Finished: finished, Projects: projects, Check: check, Prepush: prepush, Now: time.Now}
}

// failLine is the first red line of crow-check, else its last line.
func failLine(out string) string {
	lines := strings.Split(strings.TrimSpace(out), "\n")
	for _, l := range lines {
		if strings.Contains(strings.ToLower(l), "fail") {
			return strings.TrimSpace(l)
		}
	}
	return strings.TrimSpace(lines[len(lines)-1])
}

// landRun runs the land tick once per core tick, after autopilot. A pass still going skips the next.
type landRun struct {
	run  func() (land.Report, error)
	busy atomic.Bool
	logf func(string, ...any)
}

func newLandRun(home string, deps land.Deps, logf func(string, ...any)) *landRun {
	st := land.NewStore(home)
	return &landRun{run: func() (land.Report, error) { return land.Tick(st, deps) }, logf: logf}
}

func (l *landRun) kick() {
	if !l.busy.CompareAndSwap(false, true) {
		return
	}
	go func() {
		defer l.busy.Store(false)
		rep, err := l.run()
		if err != nil {
			l.logf("land: %v", err)
			return
		}
		for _, o := range rep.Outcomes {
			l.logf("%s (%s)", o.Line(), strings.Join(o.Steps, ", "))
		}
	}()
}
