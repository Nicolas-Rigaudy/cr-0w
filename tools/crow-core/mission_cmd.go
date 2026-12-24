package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"text/tabwriter"
	"time"

	"crow-core/contract"
	"crow-core/internal/brief"
	"crow-core/internal/mission"
)

// stopRun stops a live run through `crow-runs stop` of the engine checkout.
func stopRun(engine string) func(string) error {
	if engine == "" {
		return nil
	}
	return func(run string) error {
		out, err := exec.Command(filepath.Join(engine, "bin", "crow-runs"), "stop", run).CombinedOutput()
		if err != nil {
			return fmt.Errorf("crow-runs stop: %v: %s", err, strings.TrimSpace(string(out)))
		}
		return nil
	}
}

// followupTTL is how long the follow-up rows of crow-pending stay cached.
const followupTTL = time.Minute

// followupIdleTTL is the same with no client open: only the phone notices read them then.
const followupIdleTTL = 30 * time.Minute

// followups runs `crow-pending inbox` of the engine checkout (item_238), at most once per
// followupTTL. The second function settles a row by its id (`crow-pending settle` ticks the
// source line) and drops the cached rows.
func followups(engine string, idle func() bool) (func() ([]byte, error), func(string) error) {
	if engine == "" {
		return nil, nil
	}
	var (
		mu   sync.Mutex
		at   time.Time
		out  []byte
		last error
	)
	bin := filepath.Join(engine, "bin", "crow-pending")
	list := func() ([]byte, error) {
		mu.Lock()
		defer mu.Unlock()
		keep := followupTTL
		if idle != nil && idle() {
			keep = followupIdleTTL
		}
		if !at.IsZero() && time.Since(at) < keep {
			return out, last
		}
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		b, err := exec.CommandContext(ctx, bin, "inbox").Output()
		at, out, last = time.Now(), b, err
		if err != nil {
			out, last = nil, fmt.Errorf("crow-pending inbox: %w", err)
		}
		return out, last
	}
	settle := func(id string) error {
		mu.Lock()
		defer mu.Unlock()
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		b, err := exec.CommandContext(ctx, bin, "settle", id).CombinedOutput()
		at = time.Time{}
		if err != nil {
			why := strings.TrimPrefix(strings.TrimSpace(string(b)), "crow-pending: ")
			if why == "" {
				why = err.Error()
			}
			return errors.New(why)
		}
		return nil
	}
	return list, settle
}

// missionCmd runs `mission new|ensure|list|show|stop|cancel|brief`.
func missionCmd(env mission.Env, args []string, stdout io.Writer) error {
	if len(args) == 0 {
		return fmt.Errorf("mission: want new, ensure, list, show, stop, cancel or brief")
	}
	sub, args := args[0], args[1:]
	fs := flag.NewFlagSet("mission "+sub, flag.ContinueOnError)
	asJSON := fs.Bool("json", false, "print JSON")
	var spec mission.Spec
	var link mission.Link
	var gates, reason string
	var write bool
	switch sub {
	case "ensure":
		fs.StringVar(&link.Project, "project", "", "registry name or alias")
		fs.StringVar(&link.EndState, "end-state", "", "what done looks like")
		fs.StringVar(&link.Logics, "logics", "", "Logics ref or ticket key the work is for")
		fs.StringVar(&link.Goal, "goal", "", "the task (default: the end state)")
	case "new":
		fs.StringVar(&spec.Goal, "goal", "", "what the mission is for")
		fs.StringVar(&spec.Kind, "kind", "", "kind file name")
		fs.StringVar(&spec.Project, "project", "", "registry name or alias")
		fs.StringVar(&spec.EndState, "end-state", "", "what done looks like")
		fs.StringVar(&spec.Key, "key", "", "short part of the id (default: from the goal)")
		fs.StringVar(&spec.Scope, "scope", "", "work, personal or crow (hub is crow; default: the project's); drives the account pick")
		fs.StringVar(&spec.DataClass, "data-class", "", "work, personal or private")
		fs.StringVar(&gates, "gates", "\x00", "comma list of plan, report, mockup (empty for none)")
		fs.StringVar(&spec.Autonomy, "autonomy", "", "ask, notify or auto")
	case "cancel":
		fs.StringVar(&reason, "reason", "", "why the mission stops")
	case "brief":
		fs.BoolVar(&write, "write", false, "write brief.md in the mission dir instead of printing it")
	case "list", "show", "stop":
	default:
		return fmt.Errorf("mission: unknown subcommand %q", sub)
	}
	// Flags may follow the positional id.
	var pos []string
	for {
		if err := fs.Parse(args); err != nil {
			return err
		}
		if fs.NArg() == 0 {
			break
		}
		pos = append(pos, fs.Arg(0))
		args = fs.Args()[1:]
	}
	var ref string
	switch sub {
	case "show", "stop", "cancel", "brief":
		if len(pos) != 1 {
			return fmt.Errorf("mission %s: want one mission id", sub)
		}
		ref = pos[0]
	default:
		if len(pos) != 0 {
			return fmt.Errorf("mission %s: unexpected argument %q", sub, pos[0])
		}
	}

	switch sub {
	case "new":
		if gates != "\x00" {
			g := []string{}
			for _, x := range strings.Split(gates, ",") {
				if x = strings.TrimSpace(x); x != "" {
					g = append(g, x)
				}
			}
			spec.Gates = &g
		}
		spec.Scope = mission.MissionScope(spec.Scope)
		m, err := env.NewLive(spec)
		if err != nil {
			return err
		}
		return printMission(stdout, m, *asJSON)
	case "ensure":
		m, created, err := env.Ensure(link)
		if err != nil {
			return err
		}
		if *asJSON {
			return printJSON(stdout, map[string]any{"id": m.ID, "created": created})
		}
		fmt.Fprintln(stdout, m.ID)
		return nil
	case "list":
		ms, err := env.List()
		if err != nil {
			return err
		}
		if *asJSON {
			if ms == nil {
				ms = []contract.Mission{}
			}
			return printJSON(stdout, ms)
		}
		w := tabwriter.NewWriter(stdout, 0, 0, 2, ' ', 0)
		fmt.Fprintln(w, "ID\tSTATE\tPROJECT\tGOAL")
		for _, m := range ms {
			fmt.Fprintf(w, "%s\t%s\t%s\t%s\n", m.ID, m.State, m.Project, m.Goal)
		}
		return w.Flush()
	case "show":
		m, err := env.Show(ref)
		if err != nil {
			return err
		}
		notes, err := env.SteerNotes(m.ID)
		if err != nil {
			return err
		}
		if *asJSON {
			return printJSON(stdout, struct {
				contract.Mission
				Steer []brief.Steer `json:"steer,omitempty"`
			}{m, notes})
		}
		if err := printMission(stdout, m, false); err != nil {
			return err
		}
		for _, n := range notes {
			state := "unread"
			if n.Read {
				state = "read"
			}
			fmt.Fprintf(stdout, "  steer     %s (%s) %s\n", n.At, state, n.Text)
		}
		return nil
	case "stop":
		m, err := env.Stop(ref, "cli")
		if err != nil {
			return err
		}
		return printMission(stdout, m, *asJSON)
	case "brief":
		dir, in, err := env.Brief(ref)
		if err != nil {
			return err
		}
		if !write {
			_, err := io.WriteString(stdout, brief.Render(in))
			return err
		}
		if err := brief.Write(dir, in); err != nil {
			return err
		}
		fmt.Fprintln(stdout, filepath.Join(dir, "brief.md"))
		return nil
	default: // cancel
		m, err := env.Cancel(ref, reason, "cli", func(s string) { fmt.Fprintln(os.Stderr, "crow-core: warning:", s) })
		if err != nil {
			return err
		}
		return printMission(stdout, m, *asJSON)
	}
}

// steerCmd runs `steer <id|prefix> "text"`.
func steerCmd(env mission.Env, args []string, stdout io.Writer) error {
	asJSON := false
	var pos []string
	for _, a := range args {
		if a == "--json" {
			asJSON = true
		} else {
			pos = append(pos, a)
		}
	}
	if len(pos) < 2 {
		return fmt.Errorf(`steer: want a mission id and a text: steer <id> "text"`)
	}
	res, err := env.Steer(pos[0], strings.Join(pos[1:], " "), "cli")
	if err != nil {
		return err
	}
	if asJSON {
		return printJSON(stdout, res)
	}
	fmt.Fprintf(stdout, "%s: note kept, %d unread\n", res.Mission, res.Unread)
	return nil
}

func printMission(w io.Writer, m contract.Mission, asJSON bool) error {
	if asJSON {
		return printJSON(w, m)
	}
	fmt.Fprintf(w, "%s  %s\n", m.ID, m.State)
	fmt.Fprintf(w, "  project   %s (%s, data %s)\n", m.Project, m.Scope, m.DataClass)
	fmt.Fprintf(w, "  goal      %s\n", m.Goal)
	fmt.Fprintf(w, "  end state %s\n", m.EndState)
	fmt.Fprintf(w, "  autonomy  %s, gates [%s]\n", m.Autonomy, strings.Join(m.Gates, ", "))
	fmt.Fprintf(w, "  budget    %d min, $%.2f, %d resumes\n", m.Budget.TimeMin, m.Budget.BudgetUSD, m.Budget.Resumes)
	fmt.Fprintf(w, "  runs      %d, version %d\n", len(m.Runs), m.Version)
	if m.Held != "" {
		fmt.Fprintf(w, "  held      %s\n", m.Held)
	}
	if m.Incident != "" {
		fmt.Fprintf(w, "  incident  %s\n", m.Incident)
	}
	return nil
}
