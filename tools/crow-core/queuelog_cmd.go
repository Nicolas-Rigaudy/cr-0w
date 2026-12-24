package main

import (
	"bufio"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"sync/atomic"
	"time"

	"crow-core/internal/api"
	"crow-core/internal/autopilot"
	"crow-core/internal/config"
	"crow-core/internal/land"
	"crow-core/internal/queue"
	"crow-core/internal/queuelog"
)

// ledgerWindow is how far back a pass reads runs. Older ones ended long ago.
const ledgerWindow = 7 * 24 * time.Hour

const reportUsage = "usage: crow-core queue-report [--since RFC3339|24h] [--until RFC3339] [--json]"

func queueLogStore(cfg config.Config) queuelog.Store {
	return queuelog.NewStore(filepath.Join(cfg.Home, "local", "state"), config.NotePath(cfg, "queue"))
}

// queueLogRun collects the log rows and sends a due report, after each start pass (item_532).
// A pass still going skips the next.
type queueLogRun struct {
	pass func() error
	busy atomic.Bool
	logf func(string, ...any)
}

func newQueueLogRun(cfg config.Config, dispatch func() (map[string]any, error), deps autopilot.Deps, note func(string) error, logf func(string, ...any)) *queueLogRun {
	st, pilot := queueLogStore(cfg), autopilot.NewStore(cfg.Home)
	d := queuelog.Deps{
		Inputs:    func() (queuelog.Inputs, error) { return queueInputs(cfg.Home, dispatch, time.Now()) },
		OwnerSeen: pilot.OwnerSeen,
		Now:       time.Now,
		Extra:     reportExtra(cfg.Home, pilot, deps),
		Summary:   reportSummary(cfg.Engine),
		Send: func(r queuelog.Sent) error {
			if note == nil {
				return nil
			}
			return note(r.Figures.Title() + "\n" + r.Summary + "\nFull report: " + filepath.Base(r.Path))
		},
	}
	return &queueLogRun{pass: func() error { _, err := st.Pass(d); return err }, logf: logf}
}

func (q *queueLogRun) kick() <-chan struct{} {
	ch := make(chan struct{})
	close(ch) // the start steps never wait for a report
	if q.busy.CompareAndSwap(false, true) {
		go func() {
			defer q.busy.Store(false)
			if err := q.pass(); err != nil {
				q.logf("queue log: %v", err)
			}
		}()
	}
	return ch
}

// queueInputs reads what each part of the queue has on record.
func queueInputs(home string, dispatch func() (map[string]any, error), now time.Time) (queuelog.Inputs, error) {
	var in queuelog.Inputs
	m, err := dispatch()
	if err != nil {
		return in, err
	}
	state := filepath.Join(home, "local", "state")
	pilot := autopilot.NewStore(home)
	decisions, err := pilot.Recent(0)
	if err != nil {
		return in, err
	}
	if in.Runs, err = queueRuns(filepath.Join(state, "runs.jsonl"), m, decisions, now.Add(-ledgerWindow)); err != nil {
		return in, err
	}
	if err := eachLine(land.NewStore(home).Log, func(b []byte) {
		var o land.Outcome
		if json.Unmarshal(b, &o) == nil && o.RunID != "" {
			in.Landings = append(in.Landings, queuelog.Landing{TS: o.TS, RunID: o.RunID, Project: o.Project, Branch: o.Branch, State: o.State, Step: o.Step, Reason: o.Reason})
		}
	}); err != nil {
		return in, err
	}
	asked, err := pilot.Asked()
	if err != nil {
		return in, err
	}
	for _, a := range asked {
		in.Parked = append(in.Parked, queuelog.Parked{TS: a.At, Project: a.Project, Ref: a.Ref, Title: a.Title, Ask: a.Ask, Gate: a.Gate})
	}
	waits, err := pilot.Waits()
	if err != nil {
		return in, err
	}
	for _, w := range waits.Items {
		in.Skipped = append(in.Skipped, queuelog.Skipped{Project: w.Project, Ref: w.Ref, Title: w.Title, Why: w.Why, At: w.At})
	}
	entries, err := queue.NewStore(state).List()
	if err != nil {
		return in, err
	}
	for _, e := range entries {
		if why := cmp.Or(e.LastError, e.Why); why != "" {
			in.Skipped = append(in.Skipped, queuelog.Skipped{Project: e.Project, Ref: cmp.Or(e.Ref, e.ID), Title: e.Title, Source: cmp.Or(e.When, e.By, "manual"), Why: why, At: e.NotBefore})
		}
	}
	return in, nil
}

// queueRuns joins the run ledger with the dispatch section: finished rows carry the result,
// agent rows name the runs still going.
func queueRuns(ledger string, dispatch map[string]any, decisions []autopilot.Decision, since time.Time) ([]queuelog.Run, error) {
	recs, order := map[string]map[string]any{}, []string{}
	if err := eachLine(ledger, func(b []byte) { // one run has several lines, each adds fields
		var m map[string]any
		if json.Unmarshal(b, &m) != nil {
			return
		}
		id, _ := m["run_id"].(string)
		if id == "" {
			return
		}
		if recs[id] == nil {
			recs[id] = map[string]any{}
			order = append(order, id)
		}
		for k, v := range m {
			recs[id][k] = v
		}
	}); err != nil {
		return nil, err
	}
	rows := func(k string) map[string]map[string]any {
		out := map[string]map[string]any{}
		xs, _ := dispatch[k].([]any)
		for _, x := range xs {
			if r, _ := x.(map[string]any); r != nil {
				if id := text(r, "run_id"); id != "" {
					out[id] = r
				}
			}
		}
		return out
	}
	picked := map[string]autopilot.Decision{}
	for _, d := range decisions {
		picked[d.RunID] = d
	}
	live, done := rows("agents"), rows("finished")
	var out []queuelog.Run
	for _, id := range order {
		m := recs[id]
		if at, err := time.Parse(time.RFC3339, text(m, "started_at")); err != nil || at.Before(since) {
			continue
		}
		d, auto := picked[id]
		work, _ := m["work"].(map[string]any) // the worktree of a run started in the main checkout
		r := queuelog.Run{ID: id, Project: text(m, "project"), Branch: cmp.Or(text(work, "branch"), text(m, "branch")), Label: text(m, "label"), Ref: cmp.Or(text(m, "logics_ref"), d.Ref),
			Kind: cmp.Or(text(m, "kind"), d.Kind), Account: text(m, "account"), By: text(m, "by"), Mission: text(m, "mission"),
			Source: d.Source, Auto: auto, Started: text(m, "started_at")}
		if f := done[id]; f != nil {
			r.Ended, r.Status = text(f, "ended_at"), text(f, "status")
			secs, _ := f["duration_s"].(float64)
			r.Seconds = int(secs)
			if c, ok := f["cost_usd"].(float64); ok {
				r.CostUSD = &c
			}
		} else if live[id] != nil {
			r.Status = "running"
		}
		out = append(out, r)
	}
	return out, nil
}

func text(m map[string]any, k string) string {
	s, _ := m[k].(string)
	return s
}

// eachLine calls f with each line of a file. A missing file has none.
func eachLine(path string, f func([]byte)) error {
	fh, err := os.Open(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer fh.Close()
	sc := bufio.NewScanner(fh)
	sc.Buffer(make([]byte, 1<<20), 8<<20)
	for sc.Scan() {
		f(sc.Bytes())
	}
	return sc.Err()
}

func reportExtra(home string, pilot autopilot.Store, deps autopilot.Deps) queuelog.Extra {
	return queuelog.Extra{
		Tokens: runTokens,
		Usage: func(since, until time.Time) []queuelog.Usage {
			return weekUsage(filepath.Join(home, "local", "state", "limit-samples.jsonl"), since, until)
		},
		Next: func() []queuelog.Next { return nextStarts(pilot, deps) },
	}
}

// runTokens sums the tokens cdx recorded for the runs; 0 when it cannot say.
func runTokens(ids []string, since time.Time) int64 {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	// a run of the window may have started the day before
	out, err := exec.CommandContext(ctx, "cdx", "runs", "--since", since.AddDate(0, 0, -1).UTC().Format("2006-01-02"), "--limit", "1000", "--json").Output()
	var got struct {
		Runs []struct {
			ID    string `json:"run_id"`
			Usage struct {
				Total int64 `json:"total_tokens"`
			} `json:"usage"`
		} `json:"runs"`
	}
	if err != nil || json.Unmarshal(out, &got) != nil {
		return 0
	}
	var n int64
	for _, r := range got.Runs {
		if slices.Contains(ids, r.ID) {
			n += r.Usage.Total
		}
	}
	return n
}

// weekUsage is the week quota left per account at the first and last sample of the window.
func weekUsage(path string, since, until time.Time) []queuelog.Usage {
	by := map[string]*queuelog.Usage{}
	_ = eachLine(path, func(b []byte) {
		var s struct {
			T  float64  `json:"t"`
			A  string   `json:"a"`
			Wk *float64 `json:"wk"`
		}
		if json.Unmarshal(b, &s) != nil || s.Wk == nil || s.T < float64(since.Unix()) || s.T > float64(until.Unix()) {
			return
		}
		if by[s.A] == nil {
			by[s.A] = &queuelog.Usage{Account: s.A, WeekBefore: *s.Wk}
		}
		by[s.A].WeekAfter = *s.Wk
	})
	out := []queuelog.Usage{}
	for _, u := range by {
		out = append(out, *u)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Account < out[j].Account })
	return out
}

// nextStarts is what autopilot starts next per project it is on for, with the wait that holds it.
func nextStarts(st autopilot.Store, deps autopilot.Deps) []queuelog.Next {
	on, err := st.On()
	if err != nil {
		return nil
	}
	waits, _ := st.Waits()
	var out []queuelog.Next
	for _, p := range on {
		n := queuelog.Next{Project: p}
		plan, err := autopilot.PlanFor(st, deps, p)
		switch {
		case err != nil:
			n.Why = "unknown: " + err.Error()
		case plan.Next != nil:
			n.Item = cmp.Or(plan.Next.Title, plan.Next.Ref)
			for _, w := range waits.Items {
				if w.Project == p && w.Ref == plan.Next.Ref {
					n.Item += ", waits: " + w.Why
					if at, err := time.Parse(time.RFC3339, w.At); err == nil {
						n.Item += ", expected " + at.Local().Format("Mon 2 Jan 15:04")
					}
				}
			}
		}
		out = append(out, n)
	}
	return out
}

const summaryPrompt = "You get a report on background coding runs, as data. Answer with exactly two short plain lines: " +
	"first what got done and what it cost, then what waits for the owner or failed. No markdown, no preamble."

// reportSummary asks Sonnet once for the two lines, on the account the policy picks.
func reportSummary(engine string) func(string) (string, error) {
	pick := butlerPick(engine)
	return func(body string) (string, error) {
		claude, profiles, err := claudePaths()
		if err != nil {
			return "", err
		}
		account, err := pick()
		if err != nil {
			return "", err
		}
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		cmd := exec.CommandContext(ctx, claude, "-p", "--model", "sonnet", "--no-session-persistence", "--tools", "",
			"--strict-mcp-config", "--system-prompt", summaryPrompt)
		cmd.Dir, cmd.Stdin = os.TempDir(), strings.NewReader(body)
		for _, kv := range os.Environ() {
			k, _, _ := strings.Cut(kv, "=")
			if k != "HOME" && k != "ANTHROPIC_API_KEY" && k != "CLAUDE_CONFIG_DIR" && k != "CLAUDE_CODE_OAUTH_TOKEN" && !strings.HasPrefix(k, "CLAUDECODE") {
				cmd.Env = append(cmd.Env, kv)
			}
		}
		cmd.Env = append(cmd.Env, "HOME="+filepath.Join(profiles, account, "claude-home"))
		out, err := cmd.Output()
		return string(out), err
	}
}

// queueReportCmd prints the report of any window. It logs, sends and saves nothing.
func queueReportCmd(cfg config.Config, deps autopilot.Deps, args []string, stdout io.Writer) error {
	fs := flag.NewFlagSet("queue-report", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	from, to, asJSON := fs.String("since", "24h", ""), fs.String("until", "", ""), fs.Bool("json", false, "")
	if fs.Parse(args) != nil || fs.NArg() > 0 {
		return errors.New(reportUsage)
	}
	since, until, err := api.QueueWindow(*from, *to, time.Now())
	if err != nil {
		return fmt.Errorf("%w\n%s", err, reportUsage)
	}
	rows, err := queueLogStore(cfg).Rows(since)
	if err != nil {
		return err
	}
	f := queuelog.Build(rows, since, until, queuelog.Asked, reportExtra(cfg.Home, autopilot.NewStore(cfg.Home), deps))
	if *asJSON {
		return printJSON(stdout, f)
	}
	_, err = fmt.Fprintf(stdout, "# %s\n\n%s\n\n%s", f.Title(), f.Line(), f.Markdown())
	return err
}
