package main

import (
	"cmp"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync/atomic"
	"time"
	"unicode/utf8"

	"crow-core/internal/api"
	"crow-core/internal/autopilot"
	"crow-core/internal/land"
	"crow-core/internal/mission"
	"crow-core/internal/queue"
	"crow-core/internal/work"
)

const landUsage = "usage: crow land [status | <branch> [--project P] | drop <branch> [--project P] | list | on <project> | off <project>]"

// landCmd lists or switches the per-project land flags (item_275), which also hold the projects that land
// by themselves (`land: auto` in the registry, item_552), shows the
// land stage, or puts a branch in it by hand (item_529). projects reads the registry.
func landCmd(home string, projects func() ([]land.Project, error), args []string, stdout io.Writer) error {
	st := land.NewStore(home)
	if len(args) == 1 && args[0] == "status" {
		works, err := st.Works()
		if err != nil {
			return err
		}
		if len(works) == 0 {
			fmt.Fprintln(stdout, "the land stage is empty")
		}
		on, err := st.On()
		if err != nil {
			return err
		}
		for _, w := range works {
			held := ""
			if w.Auto {
				held = "  (by itself)"
			} else if !w.Manual() && !slices.Contains(on, w.Project) {
				held = "  (held: landing is off)"
			}
			if wait := w.WaitWords(); wait != "" {
				held += "  waits " + wait
			}
			fmt.Fprintf(stdout, "%s  %s  %s since %s%s\n", w.Project, w.Branch, w.State, w.Since, held)
		}
		return nil
	}
	drop := len(args) > 1 && args[0] == "drop"
	if drop {
		args = args[1:]
	}
	if n := len(args); (n == 1 || n == 3 && args[1] == "--project") && !strings.HasPrefix(args[0], "-") && (drop || !slices.Contains([]string{"list", "on", "off", "drop"}, args[0])) {
		all, err := projects()
		if err != nil {
			return err
		}
		name := ""
		if n == 3 {
			name = args[2]
		} else {
			cwd, err := os.Getwd()
			if err != nil {
				return err
			}
			var reg []work.Project
			for _, p := range all {
				reg = append(reg, work.Project{Name: p.Name, Path: p.Path})
			}
			if name = work.ProjectOfCwd(cwd, reg); name == "" {
				return errors.New("this folder is in no registered project: add --project P")
			}
		}
		i := slices.IndexFunc(all, func(p land.Project) bool { return p.Name == name })
		if i < 0 {
			return fmt.Errorf("no project %q in the registry", name)
		}
		if drop {
			w, err := st.Drop(name, args[0])
			if err != nil {
				return err
			}
			fmt.Fprintf(stdout, "%s of %s left the land stage at %s. A run or a landing already going is not stopped (crow runs)\n", w.Branch, name, w.State)
			return nil
		}
		w, err := st.Add(all[i], args[0], time.Now())
		if err != nil {
			return err
		}
		end := "then it lands on " + w.Main
		if all[i].Scope == "work" {
			end = "then its MR draft goes to the Inbox, nothing is pushed"
		}
		fmt.Fprintf(stdout, "%s of %s is in the land stage. The next core tick starts its review, %s. Follow it: crow land status\n", w.Branch, name, end)
		return nil
	}
	if drop {
		return errors.New(landUsage)
	}
	if len(args) == 0 || args[0] == "list" {
		on, err := st.On()
		if err != nil {
			return err
		}
		all, perr := projects()
		autos, held, err := st.Autos(all)
		if err != nil {
			return err
		}
		if len(on)+len(autos) == 0 {
			fmt.Fprintln(stdout, "landing is off for every project")
		}
		if len(on) > 0 {
			fmt.Fprintln(stdout, "landing on: "+strings.Join(on, ", "))
		}
		if len(autos) > 0 {
			fmt.Fprintln(stdout, "finished runs land by themselves: "+strings.Join(autos, ", "))
		}
		if len(held) > 0 {
			fmt.Fprintln(stdout, "held by crow land off: "+strings.Join(held, ", "))
		}
		return perr
	}
	if len(args) != 2 || (args[0] != "on" && args[0] != "off") {
		return errors.New(landUsage)
	}
	if err := st.Set(args[1], args[0] == "on"); err != nil {
		return err
	}
	fmt.Fprintf(stdout, "landing %s for %s\n", args[0], args[1])
	all, _ := projects() // the switch is set: a registry that cannot be read only costs the note
	if args[0] == "on" && slices.ContainsFunc(all, func(p land.Project) bool { return p.Name == args[1] && p.Land == "ask" }) {
		fmt.Fprintf(stdout, "%s has land: ask in the registry: it still asks before every landing\n", args[1])
	}
	return nil
}

// registryProjects reads the registry through crow-registry, for a command outside the core service.
func registryProjects(engine string) func() ([]land.Project, error) {
	return func() ([]land.Project, error) {
		out, err := exec.Command(filepath.Join(engine, "bin", "crow-registry"), "json").Output()
		if err != nil {
			return nil, fmt.Errorf("crow-registry: %w", withStderr(err))
		}
		var m map[string]any
		if err := json.Unmarshal(out, &m); err != nil {
			return nil, fmt.Errorf("crow-registry: %w", err)
		}
		return api.LandProjects(m), nil
	}
}

// withStderr adds what the command of a failed Output() printed on stderr.
func withStderr(err error) error {
	var ee *exec.ExitError
	if errors.As(err, &ee) {
		if text := strings.TrimSpace(string(ee.Stderr)); text != "" {
			return fmt.Errorf("%w: %s", err, text)
		}
	}
	return err
}

// stageRefusal says whether a start crow-runs refused can pass later. A code in neither list stays
// as it is: the stage tries it a few times.
func stageRefusal(err error) error {
	var de *mission.DispatchError
	if !errors.As(err, &de) {
		return err
	}
	switch de.Code {
	case "too_many_runs", "cwd_busy", "no_allowed_account", "session_busy":
		return fmt.Errorf("%w: %s", land.ErrWait, de.Message)
	case "outward_action", "bad_cwd", "invalid_cwd", "folder_project", "unlanded_work", "bad_kind", "account_limit":
		return fmt.Errorf("%w: %s", land.ErrRefused, de.Message)
	}
	return err
}

// stageDeps wires the review and repair runs, the Inbox draft and the land hook (item_529).
func stageDeps(home, engine string, asks mission.Env, slots func() (int, int, error)) land.StageDeps {
	d := land.StageDeps{
		Home: home, Slots: slots, Hook: runChecks,
		Dispatch: func(project, label, kind, prompt, cwd string) error {
			if !launching.begin("land stage") {
				return land.ErrHeld
			}
			defer launching.end("land stage")
			extra := []string{"--kind", kind, "--cwd", cwd, "--by", queue.Auto}
			if kind == land.ReviewLow {
				extra[1] = "review"
				extra = append(extra, "--model", "sonnet")
			}
			_, err := crowRunsDispatch(engine, project, label, prompt, extra...)
			return stageRefusal(err)
		},
		Final: func(run string) (string, error) {
			out, err := exec.Command(filepath.Join(engine, "bin", "crow-runs"), "final", run).Output()
			return string(out), withStderr(err)
		},
		Post: func(q land.Draft) (string, error) {
			ask := autopilot.AskDoc{Project: q.Project, Title: q.Title, Summary: q.Summary, Question: q.Question,
				Attach: []string{q.Doc}, Recommend: q.Recommend}
			for _, o := range q.Options {
				ask.Options = append(ask.Options, autopilot.AskOption{Label: o[0], Why: o[1]})
			}
			return postAutopilotAsk(asks)(ask)
		},
		Reply: func(id string) (land.Reply, error) {
			a, err := asks.FindAsk(id)
			if errors.Is(err, mission.ErrNotFound) {
				return land.Reply{}, nil // a removed ask is a no
			}
			if err != nil {
				return land.Reply{}, err
			}
			r := land.Reply{Open: a.State == "open"}
			if a.State == "answered" && a.Answer != nil {
				r.Nest = a.Answer.Surface == api.Surface
				if len(a.Answer.Picks) == 1 && strings.TrimSpace(a.Answer.Other+a.Answer.Note) == "" {
					r.Pick = a.Answer.Picks[0]
				}
			}
			return r, nil
		},
	}
	if asks.NotesDir != "" { // the owner reads the draft in the vault too
		d.Docs = filepath.Join(asks.NotesDir, "Drafts")
	}
	return d
}

// landDeps wires a land tick to the dispatch section (finished runs), the registry, the
// project's own check commands and the engine's prepush script. Both run as plain processes: no Claude, no prompt.
func landDeps(engine string, finished func() ([]land.Run, error), projects func() ([]land.Project, error)) land.Deps {
	prepush := func(cwd, stdin string) (string, error) {
		out, err := runScoped(cwd, stdin, filepath.Join(engine, "bin", "crow-prepush-check"))
		return strings.TrimSpace(out), err
	}
	return land.Deps{Finished: finished, Projects: projects, Check: runChecks, Prepush: prepush, StopOld: stopOldChecks, Now: time.Now}
}

// Caps of the detail after the names in a failure; the names are never cut. They leave room
// for every error of a red linter (item_543).
const (
	checkDetail = 4000 // the whole detail
	checkLine   = 300  // one line of a command's output
	checkLines  = 40   // lines kept of one command, the rest is counted
)

var (
	crowCheckFail = regexp.MustCompile(`^fail\s+(\S+)\s*(.*)$`) // a red crow-check row: status, group, note
	// A line that names a failure: FAIL, an error word, or a linter's path:line.
	failLine = regexp.MustCompile(`FAIL|\b(error|ERROR)\b|^[^\s:]+:\d+[:\s]`)
	lineCol  = regexp.MustCompile(`^\d+:\d+\s`) // an ESLint line, its file stands above
	ansiCode = regexp.MustCompile("\x1b\\[[0-9;]*[A-Za-z]")
)

// scoped reports whether the landing commands get their own scope: core runs as a service.
func scoped() bool {
	_, err := exec.LookPath("systemd-run")
	return err == nil && os.Getenv("INVOCATION_ID") != ""
}

// landUnit starts the scope names of the run in worktree cwd. A run keeps its worktree, so the next
// core finds the scopes the last one left there.
func landUnit(cwd string) string {
	sum := sha256.Sum256([]byte(filepath.Clean(cwd)))
	return fmt.Sprintf("crow-land-%x-", sum[:8])
}

var landScopes atomic.Int64 // numbers the scopes: systemd frees a name a moment after its command ends

// ownScope runs argv in its own systemd user scope when core runs as a service, so a core restart
// does not kill it with the core's cgroup (crow_term.own_scope does the same for dispatched runs).
func ownScope(cwd string, argv []string) []string {
	if !scoped() {
		return argv
	}
	unit := fmt.Sprintf("--unit=%s%d-%d", landUnit(cwd), os.Getpid(), landScopes.Add(1))
	return append([]string{"systemd-run", "--user", "--scope", "--quiet", "--collect", unit, "--property=TimeoutStopSec=10s"}, argv...)
}

// stopOldChecks stops the landing commands that still run in worktree cwd after a core restart cut
// their landing, and waits for their end. systemd kills them after 10 s.
func stopOldChecks(cwd string) error {
	if !scoped() {
		return nil
	}
	out, err := exec.Command("systemctl", "--user", "stop", landUnit(cwd)+"*.scope").CombinedOutput() // none: no error
	if err != nil {
		return fmt.Errorf("systemctl stop: %w: %s", err, strings.TrimSpace(string(out)))
	}
	return nil
}

// runScoped runs argv from cwd in its own scope and returns its output. The output goes to a file:
// on a pipe the command would die at its first write once core is gone.
func runScoped(cwd, stdin string, argv ...string) (string, error) {
	f, err := os.CreateTemp("", "crow-land-*.log")
	if err != nil {
		return "", err
	}
	defer f.Close()
	if err := os.Remove(f.Name()); err != nil { // open and unlinked: a core cut here leaves no file
		return "", err
	}
	argv = ownScope(cwd, argv)
	c := exec.Command(argv[0], argv[1:]...)
	c.Dir, c.Stdout, c.Stderr = cwd, f, f
	if stdin != "" {
		c.Stdin = strings.NewReader(stdin)
	}
	err = c.Run()
	out, rerr := io.ReadAll(io.NewSectionReader(f, 0, math.MaxInt64)) // from the start, the command moved the offset
	return string(out), cmp.Or(err, rerr)
}

// runChecks runs every check command from cwd, also after a red one. On failure it returns
// "failed: <names>" with the detail of each.
func runChecks(cmds []string, cwd string) (string, error) {
	type red struct {
		cmd, out string
		err      error
	}
	var reds []red
	for _, cmd := range cmds {
		out, err := runScoped(cwd, "", "sh", "-c", cmd)
		if err == nil {
			continue
		}
		reds = append(reds, red{cmd, strings.ReplaceAll(out, cwd+"/", ""), err})
	}
	if len(reds) == 0 {
		return "", nil
	}
	var names, details []string
	room := checkDetail
	for i, r := range reds { // each gets an equal share of the room the ones before left
		n, d := failures(r.cmd, r.out, r.err, room/(len(reds)-i))
		names, details = append(names, n...), append(details, d)
		room -= utf8.RuneCountInString(d)
	}
	return "failed: " + strings.Join(names, ", ") + ". " + strings.Join(details, "; "), reds[0].err
}

// failures names what went red in one command: the red groups of crow-check output, else the
// command itself with every line that names a failure, or its last line when none does.
// The detail keeps to room characters, and a command's dropped lines are counted.
func failures(cmd, out string, err error, room int) (names []string, detail string) {
	lines := strings.Split(strings.TrimSpace(ansiCode.ReplaceAllString(out, "")), "\n")
	var red, notes []string
	file := "" // ESLint names a file on its own line, then its errors as line:column
	for _, l := range lines {
		l = strings.TrimSpace(l)
		if lineCol.MatchString(l) {
			if file != "" {
				l = file + ":" + l
			}
		} else if l != "" {
			file = l
		}
		if m := crowCheckFail.FindStringSubmatch(l); m != nil {
			names, notes = append(names, m[1]), append(notes, m[1]+": "+m[2])
		} else if failLine.MatchString(l) && !slices.Contains(red, l) {
			red = append(red, l)
		}
	}
	if len(names) > 0 {
		return names, clip(strings.Join(notes, "; "), room)
	}
	if len(red) == 0 {
		red = []string{cmp.Or(strings.TrimSpace(lines[len(lines)-1]), err.Error())}
	}
	cmd = strings.Join(strings.Fields(cmd), " ") // a multi-line command stays one name
	detail = clip(cmd, checkLine) + ": "
	for i, l := range red {
		l = clip(l, checkLine)
		if i > 0 {
			l = ", " + l
		}
		if i == checkLines || i > 0 && utf8.RuneCountInString(detail+l)+len(", and 1000 more") > room {
			detail += fmt.Sprintf(", and %d more", len(red)-i)
			break
		}
		detail += l
	}
	return []string{cmd}, detail
}

// clip cuts s to n characters.
func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n]) + "…"
	}
	return s
}

// finishedItems hides the rounds of a prep item that still waits for answers or runs again
// from the land tick (item_524). The owner's tap still sees them.
func finishedItems(st autopilot.Store, d land.Deps) land.Deps {
	all := d.Finished
	d.Finished = func() ([]land.Run, error) {
		runs, err := all()
		if err != nil {
			return nil, err
		}
		var out []land.Run
		for _, r := range runs {
			open, err := st.Unfinished(r.Project, r.Label)
			if err != nil {
				return nil, err
			}
			if !open {
				out = append(out, r)
			}
		}
		return out, nil
	}
	return d
}

// landRun runs the land tick once per core tick, after autopilot. A pass still going skips the next.
type landRun struct {
	run   func() (land.Report, error)
	after func(land.Outcome) // away mode hears every outcome, nil in tests
	taps  func()             // the owner's taps that wait, nil in tests
	busy  atomic.Bool
	logf  func(string, ...any)
}

func newLandRun(home string, deps land.Deps, logf func(string, ...any)) *landRun {
	st := land.NewStore(home)
	return &landRun{run: func() (land.Report, error) { return land.Tick(st, deps) }, logf: logf}
}

func (l *landRun) kick() {
	if l.taps != nil { // first, and also while a pass still runs
		l.taps()
	}
	if !l.busy.CompareAndSwap(false, true) {
		return
	}
	go func() {
		defer l.busy.Store(false)
		rep, err := l.run()
		if len(rep.Held) > 0 {
			l.logf("land: not started while a core restart waits: %s", strings.Join(rep.Held, ", "))
		}
		if err != nil {
			l.logf("land: %v", err)
			return
		}
		for _, n := range rep.Notes {
			l.logf("%s", n)
		}
		for _, o := range rep.Outcomes {
			l.logf("%s (%s)", o.Line(), strings.Join(o.Steps, ", "))
			if l.after != nil {
				l.after(o)
			}
		}
	}()
}
