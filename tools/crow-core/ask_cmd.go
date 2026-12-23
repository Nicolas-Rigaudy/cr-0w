package main

import (
	"flag"
	"fmt"
	"io"
	"os"
	"slices"
	"strconv"
	"strings"
	"text/tabwriter"
	"time"

	"crow-core/internal/mission"
)

// many collects a repeated string flag.
type many []string

func (m *many) String() string     { return strings.Join(*m, ", ") }
func (m *many) Set(v string) error { *m = append(*m, v); return nil }

// parseAskSession reads --session account:pid, the session the answer goes to.
func parseAskSession(v string) (mission.AskSession, error) {
	acct, pid, _ := strings.Cut(v, ":")
	p, err := strconv.Atoi(pid)
	if acct == "" || err != nil || p <= 0 {
		return mission.AskSession{}, fmt.Errorf("ask post: --session %q: want account:pid", v)
	}
	return mission.AskSession{Account: acct, Pid: p}, nil
}

// askSession is the asking cdx session from the environment cdx gives a launch: the
// account and the launcher pid `cdx send --pid` takes. Outside cdx it is empty and the
// answer stays on the record.
func askSession(getenv func(string) string) mission.AskSession {
	s := mission.AskSession{Account: getenv("CDX_SESSION_NAME")}
	if p, err := strconv.Atoi(getenv("CDX_AGENT_PID")); err == nil && p > 0 && s.Account != "" {
		s.Pid = p
	} else {
		s.Account = ""
	}
	s.Cwd, _ = os.Getwd()
	return s
}

// askCmd runs `ask post|wait|show|list|cancel`.
func askCmd(env mission.Env, args []string, getenv func(string) string, stdout io.Writer) error {
	if len(args) == 0 {
		return fmt.Errorf("ask: want post, wait, show, list or cancel")
	}
	sub, args := args[0], args[1:]
	switch sub {
	case "post", "wait", "show", "list", "cancel":
	default:
		return fmt.Errorf("ask: unknown subcommand %q", sub)
	}
	fs := flag.NewFlagSet("ask "+sub, flag.ContinueOnError)
	asJSON := fs.Bool("json", false, "print JSON")
	all := fs.Bool("all", false, "list answered and dropped asks too")
	timeout := fs.Int("timeout", 0, "seconds to wait, 0 waits until answered")
	title := fs.String("title", "", "short title of the ask")
	question := fs.String("question", "", "the question")
	summary := fs.String("summary", "", "context the owner reads first: what this is, what was looked at, what is at stake")
	recommend := fs.Int("recommend", 0, "recommended option number")
	multi := fs.Bool("multi", false, "the owner may pick several options")
	other := fs.Bool("other", false, "the owner may answer outside the options")
	project := fs.String("project", "", "project the ask is about")
	child := fs.String("child", "", "registry id of the child the ask is for (supervisor)")
	session := fs.String("session", "", "account:pid of the session that gets the answer (default: this session)")
	run := fs.String("run", "", "ended run whose question this is: the answer goes on its item or starts a fresh run, never to a session")
	item := fs.String("item", "", "Logics item the answer is written on (default: the run's own; with --run)")
	var options, attach, starts, files many
	fs.Var(&starts, "start", "option number that starts a fresh run, the others only record (repeat; with --run)")
	fs.Var(&files, "file", "path of a draft or report the question names (repeat; with --run)")
	fs.Var(&options, "option", `an option, "label::description" (repeat)`)
	fs.Var(&attach, "attach", "a file shown with the ask, copied into it (repeat)")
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
	one := func() (string, error) {
		if len(pos) != 1 {
			return "", fmt.Errorf("ask %s: want one ask id", sub)
		}
		return pos[0], nil
	}

	switch sub {
	case "post":
		if len(pos) != 0 {
			return fmt.Errorf("ask post: unexpected argument %q", pos[0])
		}
		spec := mission.AskSpec{Title: *title, Summary: *summary, Question: *question, Recommend: *recommend, Multi: *multi,
			Other: *other, Attachments: attach, Project: *project, Child: *child, Session: askSession(getenv)}
		if *session != "" {
			s, err := parseAskSession(*session)
			if err != nil {
				return err
			}
			spec.Session = s
		}
		for _, o := range options {
			label, desc, _ := strings.Cut(o, "::")
			spec.Options = append(spec.Options, mission.AskOption{Label: strings.TrimSpace(label), Description: strings.TrimSpace(desc)})
		}
		for _, v := range starts {
			n, err := strconv.Atoi(v)
			if err != nil || n < 1 || n > len(spec.Options) {
				return fmt.Errorf("ask post: --start %q: want an option number", v)
			}
			spec.Options[n-1].Starts = true
		}
		if *run != "" {
			from, err := env.RunFrom(*run, *item, files)
			if err != nil {
				return fmt.Errorf("ask post: %w", err)
			}
			spec.From, spec.Session = from, mission.AskSession{}
		} else if *item != "" || len(files) > 0 {
			return fmt.Errorf("ask post: --item and --file go with --run")
		}
		if err := mission.CheckAskStandard(&spec); err != nil {
			return fmt.Errorf("ask post: %w", err)
		}
		a, err := env.PostAsk(spec)
		if err != nil {
			return err
		}
		if *asJSON {
			return printJSON(stdout, a)
		}
		fmt.Fprintln(stdout, a.ID)
		return nil
	case "list":
		asks, err := env.ListAsks()
		if err != nil {
			return err
		}
		if !*all {
			asks = slices.DeleteFunc(asks, func(a mission.Ask) bool { return a.State != "open" })
		}
		if *asJSON {
			return printJSON(stdout, asks)
		}
		w := tabwriter.NewWriter(stdout, 0, 0, 2, ' ', 0)
		fmt.Fprintln(w, "ASK\tSTATE\tPROJECT\tTITLE")
		for _, a := range asks {
			fmt.Fprintf(w, "%s\t%s\t%s\t%s\n", a.ID, a.State, a.Project, a.Title)
		}
		return w.Flush()
	case "wait":
		ref, err := one()
		if err != nil {
			return err
		}
		a, err := env.WaitAsk(ref, time.Duration(*timeout)*time.Second, time.Second)
		if err != nil {
			return err
		}
		if a.State != "answered" {
			return fmt.Errorf("ask %s is %s", a.ID, a.State)
		}
		return printJSON(stdout, a.Answer) // always JSON: the asking session parses it
	case "cancel":
		ref, err := one()
		if err != nil {
			return err
		}
		a, err := env.CancelAsk(ref, "cli")
		if err != nil {
			return err
		}
		if *asJSON {
			return printJSON(stdout, a)
		}
		fmt.Fprintf(stdout, "%s  %s\n", a.ID, a.State)
		return nil
	default: // show
		ref, err := one()
		if err != nil {
			return err
		}
		a, err := env.FindAsk(ref)
		if err != nil {
			return err
		}
		if *asJSON {
			return printJSON(stdout, a)
		}
		printAsk(stdout, a)
		return nil
	}
}

func printAsk(w io.Writer, a mission.Ask) {
	fmt.Fprintf(w, "%s  %s, %s\n", a.ID, a.Title, a.State)
	if a.Summary != "" {
		fmt.Fprintf(w, "  summary   %s\n", a.Summary)
	}
	fmt.Fprintf(w, "  question  %s\n", a.Question)
	for i, o := range a.Options {
		mark := " "
		if a.Recommend == i+1 {
			mark = "*"
		}
		line := fmt.Sprintf("    %s %d  %s", mark, i+1, o.Label)
		if o.Description != "" {
			line += ": " + o.Description
		}
		fmt.Fprintln(w, line)
	}
	for _, f := range a.Attachments {
		fmt.Fprintf(w, "  attach    %s\n", f)
	}
	if a.Session.Account != "" {
		fmt.Fprintf(w, "  session   %s pid %d\n", a.Session.Account, a.Session.Pid)
	}
	if a.From != nil {
		fmt.Fprintf(w, "  run       %s %s\n", a.From.Run, a.From.Item)
	}
	if a.Answer != nil {
		fmt.Fprintf(w, "  answer    %s (%s)\n", a.Answer.Text, a.Answer.Surface)
	}
	if a.Start != nil {
		fmt.Fprintf(w, "  start     %s %s %s\n", a.Start.State, a.Start.Run, a.Start.Reason)
	}
	if a.Delivery != nil {
		d := a.Delivery.State
		if a.Delivery.Error != "" {
			d += ": " + a.Delivery.Error
		}
		fmt.Fprintf(w, "  delivery  %s\n", d)
	}
}
