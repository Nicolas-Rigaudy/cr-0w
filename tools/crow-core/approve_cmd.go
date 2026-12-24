package main

import (
	"bufio"
	"context"
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"text/tabwriter"
	"time"

	"crow-core/contract"
	"crow-core/internal/api"
	"crow-core/internal/land"
	"crow-core/internal/mission"
)

// approveDeps is what the approve command takes from outside.
type approveDeps struct {
	getenv   func(string) string
	stdin    io.Reader
	tty      bool // stdin is a terminal: only a person answers there
	log      string
	projects func() ([]land.Project, error)
	every    time.Duration
}

func isTTY(f io.Reader) bool {
	t, ok := f.(*os.File)
	if !ok {
		return false
	}
	fi, err := t.Stat()
	return err == nil && fi.Mode()&os.ModeCharDevice != 0
}

// projectOf is the registry project that holds dir, worktrees included.
func projectOf(dir string, projects func() ([]land.Project, error)) string {
	if projects == nil {
		return ""
	}
	ps, err := projects()
	if err != nil {
		return ""
	}
	name, best := "", 0
	for _, p := range ps {
		root := strings.TrimRight(p.Path, "/")
		in := dir == root || slices.ContainsFunc([]string{"/", ".wt/", ".live/"}, func(s string) bool { return strings.HasPrefix(dir, root+s) })
		if root != "" && in && len(root) > best {
			name, best = p.Name, len(root)
		}
	}
	return name
}

// approveCmd runs `approve request|push|run|answer|list|show` (item_175).
func approveCmd(env mission.Env, args []string, d approveDeps, stdout io.Writer) error {
	if len(args) == 0 {
		return fmt.Errorf("approve: want request, push, run, answer, list or show")
	}
	sub, args := args[0], args[1:]
	var argv []string
	if i := slices.Index(args, "--"); i >= 0 {
		args, argv = args[:i], args[i+1:]
	}
	fs := flag.NewFlagSet("approve "+sub, flag.ContinueOnError)
	action := fs.String("action", "", "push, mr, mail or teams")
	target := fs.String("target", "", "where it goes: remote and branch, recipients, channel")
	file := fs.String("text-file", "", "file with the exact text")
	diffRef := fs.String("diff-ref", "", "commit range the text is about")
	project := fs.String("project", "", "project (default: the one of the current folder)")
	timeout := fs.Int("timeout", 1800, "seconds to wait for the answer")
	repo := fs.String("repo", ".", "repository to push")
	remote := fs.String("remote", "origin", "remote to push to")
	branch := fs.String("branch", "", "branch to push (default: the current one)")
	force := fs.Bool("force-with-lease", false, "replace the remote branch when it is still at the head shown")
	asJSON := fs.Bool("json", false, "print JSON")
	if err := fs.Parse(args); err != nil {
		return err
	}
	pos := fs.Args()
	if len(argv) > 0 && sub != "run" {
		return fmt.Errorf("approve %s: takes no command", sub)
	}

	post := func(p mission.Approval, dir string) (mission.Ask, error) {
		if len(pos) != 0 {
			return mission.Ask{}, fmt.Errorf("approve %s: unexpected argument %q", sub, pos[0])
		}
		if *project == "" {
			*project = projectOf(dir, d.projects)
		}
		a, err := env.PostApproval(mission.ApprovalSpec{Approval: p, Project: *project, Session: askSession(d.getenv),
			Timeout: time.Duration(*timeout) * time.Second})
		if err != nil {
			return a, err
		}
		fmt.Fprintf(os.Stderr, "approval %s waits in the Nest Inbox (or: crow approve answer %s)\n", a.ID, a.ID)
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
		defer stop()
		return env.WaitApproval(ctx, a.ID, d.every)
	}
	textFile := func() (string, error) {
		if *file == "" {
			return "", fmt.Errorf("approve %s: want --text-file", sub)
		}
		return filepath.Abs(*file)
	}

	switch sub {
	case "request":
		f, err := textFile()
		if err != nil {
			return err
		}
		cwd, _ := os.Getwd()
		a, err := post(mission.Approval{Action: *action, Target: *target, File: f, DiffRef: *diffRef}, cwd)
		if err != nil {
			return err
		}
		if a.Answer != nil {
			if err := printJSON(stdout, a.Answer); err != nil {
				return err
			}
		}
		return env.CheckApproved(a)
	case "push":
		top, err := exec.Command("git", "-C", *repo, "rev-parse", "--show-toplevel").Output()
		if err != nil {
			return fmt.Errorf("approve push: %s is not a git repository", *repo)
		}
		dir := strings.TrimSpace(string(top))
		if *branch == "" {
			b, err := exec.Command("git", "-C", dir, "symbolic-ref", "--short", "HEAD").Output()
			if err != nil {
				return fmt.Errorf("approve push: no current branch, want --branch")
			}
			*branch = strings.TrimSpace(string(b))
		}
		a, err := post(mission.Approval{Action: "push", Target: *remote + "/" + *branch,
			Push: &mission.PushSource{Repo: dir, Remote: *remote, Branch: *branch, Force: *force}}, dir)
		if err != nil {
			return err
		}
		return runApproved(env, a, stdout)
	case "run":
		f, err := textFile()
		if err != nil {
			return err
		}
		if !slices.Contains(argv, mission.TextArg) {
			return fmt.Errorf("approve run: want -- <command> with %s where the text goes", mission.TextArg)
		}
		cwd, err := os.Getwd()
		if err != nil {
			return err
		}
		a, err := post(mission.Approval{Action: *action, Target: *target, File: f, DiffRef: *diffRef, Command: argv, Cwd: cwd}, cwd)
		if err != nil {
			return err
		}
		return runApproved(env, a, stdout)
	case "list":
		asks, err := env.Inbox(false)
		if err != nil {
			return err
		}
		asks = slices.DeleteFunc(asks, func(it contract.InboxItem) bool { return it.Approval == nil })
		if *asJSON {
			return printJSON(stdout, asks)
		}
		w := tabwriter.NewWriter(stdout, 0, 0, 2, ' ', 0)
		fmt.Fprintln(w, "APPROVAL\tPROJECT\tTITLE")
		for _, it := range asks {
			fmt.Fprintf(w, "%s\t%s\t%s\n", strings.TrimPrefix(it.ID, mission.ApprovalPrefix), it.Project, it.Ask)
		}
		return w.Flush()
	case "show", "answer":
		if len(pos) != 1 {
			return fmt.Errorf("approve %s: want one approval id", sub)
		}
		a, err := env.FindAsk(pos[0])
		if err != nil {
			return err
		}
		if a.Approval == nil {
			return fmt.Errorf("%s is not an approval", a.ID)
		}
		if sub == "show" && *asJSON {
			return printJSON(stdout, a)
		}
		printApproval(stdout, a)
		if sub == "show" {
			return nil
		}
		return answerApproval(env, a, d, stdout)
	}
	return fmt.Errorf("approve: unknown subcommand %q", sub)
}

func printApproval(w io.Writer, a mission.Ask) {
	p := a.Approval
	fmt.Fprintf(w, "%s  %s, %s\n", a.ID, a.Title, a.State)
	if len(p.Command) > 0 {
		fmt.Fprintf(w, "runs %s\nin %s\n", a.Row().Approval.Command, p.Cwd)
	}
	fmt.Fprintf(w, "\n%s\n", p.Text)
	if a.Answer != nil {
		fmt.Fprintf(w, "answer %s %s (%s)\n", a.Answer.Text, a.Answer.Note, a.Answer.Surface)
	}
}

// answerApproval takes the owner's answer in a terminal. A session's shell has none: an agent
// cannot approve its own request here.
func answerApproval(env mission.Env, a mission.Ask, d approveDeps, stdout io.Writer) error {
	if !d.tty {
		return fmt.Errorf("approve answer: the owner answers in a terminal or in Nest")
	}
	fmt.Fprint(stdout, "approve, or reject [note]: ")
	line, err := bufio.NewReader(d.stdin).ReadString('\n')
	if err != nil && line == "" {
		return fmt.Errorf("approve answer: no answer given")
	}
	verb, note, _ := strings.Cut(strings.TrimSpace(line), " ")
	got, err := env.AnswerApproval(a.ID, verb, a.Approval.Hash, note, "cli", api.ApprovalEvent(d.log, env.Now))
	if err != nil {
		return err
	}
	fmt.Fprintln(stdout, got.Title+": "+got.Answer.Text)
	return nil
}

// runApproved runs the command of an approved request, after the last check of its text.
func runApproved(env mission.Env, a mission.Ask, stdout io.Writer) error {
	if err := env.CheckApproved(a); err != nil {
		return err
	}
	argv := a.Approval.Argv()
	cmd := exec.Command(argv[0], argv[1:]...)
	cmd.Dir, cmd.Stdout, cmd.Stderr = a.Approval.Cwd, stdout, os.Stderr
	return cmd.Run()
}
