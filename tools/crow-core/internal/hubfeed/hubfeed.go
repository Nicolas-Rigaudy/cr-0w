// Package hubfeed pushes crow events into the hub session (item_337).
//
// Sources, both files under local/state:
//   - runs-events.jsonl (crow-runs log_event): run finished, run signal, run stalled, run limit.
//   - mrs.json (crow-mrs cache): a new review thread on an MR the owner authored.
//   - sweep-findings.jsonl (bin/crow-sweep, item_385): one line per new supervisor sweep finding.
//   - child-events.jsonl (bin/crow_children.py, item_414): a child turned waiting, failed, limit or idle.
//
// Each pass reads what is new since its cursor, queues one event per change and delivers the
// queue to one consumer (item_413): the in-process supervisor agent when it is up, else the
// session `cdx vision --resolve` names, one `cdx send --from crow-core:<event>` per event.
// While the supervisor is starting the queue waits for it. Outside work hours the vision path
// waits. A pass holds hub-feed.lock, so two passes never send the same event. A
// pass sends at most PerHour messages per rolling hour; more than Burst queued events go as
// one digest labelled crow-core:batch. State lives in hub-feed.json next to the sources.
package hubfeed

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"
)

// Event kinds; each is the <event> of the crow-core:<event> sender label.
const (
	RunFinished = "run-finished"
	Signal      = "signal"
	Stall       = "stall"
	Limit       = "limit"
	Review      = "review"
	Batch       = "batch"
	Sweep       = "sweep"
	Child       = "child"
	ChildReport = "report"
)

// Event is one queued hub message.
type Event struct {
	Key     string `json:"key"`
	Kind    string `json:"kind"`
	Project string `json:"project,omitempty"`
	Text    string `json:"text"`
	At      string `json:"at"`
	// Account and LaunchPid name the cdx launch a child event describes (item_530): the vision path
	// never sends the event there.
	Account   string `json:"account,omitempty"`
	LaunchPid int    `json:"launch_pid,omitempty"`
}

// Hours are the owner's work hours: events wait outside them.
type Hours struct {
	Days       []time.Weekday
	Start, End int // minutes after midnight, End exclusive
}

// DefaultHours is Mon-Fri 09:00-19:00, the same default as the supervisor sweep (item_385).
var DefaultHours = Hours{Days: []time.Weekday{time.Monday, time.Tuesday, time.Wednesday, time.Thursday, time.Friday},
	Start: 9 * 60, End: 19 * 60}

// ParseHours reads "mon-fri 09:00-19:00" (days optional, default Mon-Fri; "all" = every day).
func ParseHours(s string) (Hours, error) {
	s = strings.TrimSpace(strings.ToLower(s))
	if s == "" {
		return DefaultHours, nil
	}
	h := DefaultHours
	f := strings.Fields(s)
	if len(f) == 2 {
		days, err := parseDays(f[0])
		if err != nil {
			return h, err
		}
		h.Days, f = days, f[1:]
	}
	if len(f) != 1 {
		return h, fmt.Errorf("hours %q: want \"mon-fri 09:00-19:00\"", s)
	}
	a, b, ok := strings.Cut(f[0], "-")
	start, err1 := clock(a)
	end, err2 := clock(b)
	if !ok || err1 != nil || err2 != nil || end <= start {
		return h, fmt.Errorf("hours %q: want HH:MM-HH:MM with start before end", s)
	}
	h.Start, h.End = start, end
	return h, nil
}

var dayNames = []string{"sun", "mon", "tue", "wed", "thu", "fri", "sat"}

func parseDays(s string) ([]time.Weekday, error) {
	if s == "all" {
		return []time.Weekday{0, 1, 2, 3, 4, 5, 6}, nil
	}
	a, b, rng := strings.Cut(s, "-")
	i, j := slices.Index(dayNames, a), slices.Index(dayNames, b)
	if !rng {
		j = i
	}
	if i < 0 || j < 0 {
		return nil, fmt.Errorf("days %q: want mon-fri, sat or all", s)
	}
	var out []time.Weekday
	for d := i; ; d = (d + 1) % 7 {
		out = append(out, time.Weekday(d))
		if d == j {
			return out, nil
		}
	}
}

func clock(s string) (int, error) {
	t, err := time.Parse("15:04", s)
	if err != nil {
		return 0, err
	}
	return t.Hour()*60 + t.Minute(), nil
}

// Open says whether t falls in the work hours.
func (h Hours) Open(t time.Time) bool {
	m := t.Hour()*60 + t.Minute()
	return slices.Contains(h.Days, t.Weekday()) && m >= h.Start && m < h.End
}

// AgentState is what the in-process supervisor can do with an event now.
type AgentState int

const (
	AgentDown     AgentState = iota // not wanted or not configured: vision takes the event
	AgentStarting                   // wanted, not up yet: the queue waits for it
	AgentUp                         // takes events
)

// Agent is the supervisor agent in crow-core (item_413): the first consumer of every event.
type Agent interface {
	Status() AgentState
	// Take hands one event to the supervisor as a message from label.
	Take(label, text string) error
}

// CoreFresh is how long a serve pass with a supervisor keeps a standalone pass from delivering.
const CoreFresh = 5 * time.Minute

// Feed is one hub event feed.
type Feed struct {
	StateDir string // local/state: sources and hub-feed.json
	Now      func() time.Time
	Hours    Hours
	PerHour  int // messages per rolling hour (default 12)
	Burst    int // above this many queued events, one digest (default 3)
	// Agent is the in-process supervisor; nil sends to the vision target only.
	Agent Agent
	// Standalone marks a pass outside crow-core serve: it only queues while a serve pass with
	// a supervisor ran within CoreFresh, so each event has one consumer.
	Standalone bool
	// Notify sees each child report once it is delivered (Butler's one-line digest, item_436).
	Notify func(Event)
	// Resolve names the live supervisor session (`cdx vision --resolve`).
	Resolve func() (string, error)
	// HubPid is the cdx launch pid of the live hub session on target, 0 when unknown. Nil: unknown.
	HubPid func(target string) int
	// Send delivers text to session as a message from label (`cdx send --from`). A pid above 0
	// names the launch (`--pid`).
	Send func(session string, pid int, label, text string) error
	// OwnerSeen says when the owner last wrote in the hub session of target (zero when unknown).
	// Outside work hours the queue is delivered while that is under OwnerWindow old (default 30m).
	OwnerSeen   func(target string) (time.Time, error)
	OwnerWindow time.Duration
}

// state is hub-feed.json. mrs.json is refreshed by the serve mrs section (crow-mrs json).
type state struct {
	RunsOffset   int64          `json:"runs_offset"`
	SweepOffset  int64          `json:"sweep_offset"`
	ChildOffset  int64          `json:"child_offset"`
	ReportOffset int64          `json:"report_offset"`
	Reviews      map[string]int `json:"reviews"`
	Queue        []Event        `json:"queue"`
	Sent         []int64        `json:"sent"` // unix seconds of the messages of the last hour
	LastTarget   string         `json:"last_target,omitempty"`
	LastError    string         `json:"last_error,omitempty"`
	CoreSeen     int64          `json:"core_seen,omitempty"` // unix seconds of the last serve pass with a supervisor
}

// Report says what one pass did.
type Report struct {
	Queued    int      `json:"queued"`  // new events this pass
	Sent      []string `json:"sent"`    // labels delivered
	Waiting   int      `json:"waiting"` // left in the queue
	Target    string   `json:"target,omitempty"`
	Held      string   `json:"held,omitempty"` // why the queue was kept
	FirstPass bool     `json:"first_pass,omitempty"`
}

func (f Feed) stateFile() string { return filepath.Join(f.StateDir, "hub-feed.json") }

func (f Feed) load() (state, bool, error) {
	st := state{Reviews: map[string]int{}}
	b, err := os.ReadFile(f.stateFile())
	if errors.Is(err, os.ErrNotExist) {
		return st, true, nil
	}
	if err != nil {
		return st, false, err
	}
	if err := json.Unmarshal(b, &st); err != nil {
		return state{Reviews: map[string]int{}}, true, nil // a broken file restarts from now
	}
	if st.Reviews == nil {
		st.Reviews = map[string]int{}
	}
	return st, false, nil
}

func (f Feed) save(st state) error {
	b, err := json.MarshalIndent(st, "", "  ")
	if err != nil {
		return err
	}
	tmp := f.stateFile() + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, f.stateFile())
}

// Pass collects new events and delivers what the hours and the rate allow. The first pass
// (no state file) only sets the cursors: old history never floods the hub.
func (f Feed) Pass() (Report, error) {
	unlock, err := f.lock()
	if err != nil {
		return Report{}, err
	}
	defer unlock()
	now := f.Now()
	st, first, err := f.load()
	if err != nil {
		return Report{}, err
	}
	rep := Report{FirstPass: first}
	runs, off, err := f.runEvents(st.RunsOffset)
	if err != nil {
		return rep, err
	}
	st.RunsOffset = off
	sweep, off, err := f.sweepEvents(st.SweepOffset)
	if err != nil {
		return rep, err
	}
	st.SweepOffset = off
	kids, off, err := f.childEvents(st.ChildOffset)
	if err != nil {
		return rep, err
	}
	st.ChildOffset = off
	reports, off, err := f.reportEvents(st.ReportOffset)
	if err != nil {
		return rep, err
	}
	st.ReportOffset = off
	reviews := f.reviewEvents(st.Reviews, now)
	if first {
		runs, sweep, kids, reviews = nil, nil, nil, nil
	}
	for _, e := range slices.Concat(reports, runs, sweep, kids, reviews) {
		if i := slices.IndexFunc(st.Queue, func(q Event) bool { return q.Key == e.Key }); i >= 0 {
			st.Queue[i] = e // still waiting: the newest text and time win
			continue
		}
		st.Queue = append(st.Queue, e)
		rep.Queued++
	}
	if f.Agent != nil {
		st.CoreSeen = now.Unix()
	}
	f.deliver(&st, &rep, now)
	rep.Waiting = len(st.Queue)
	return rep, f.save(st)
}

// lock takes hub-feed.lock for one pass: the serve loop and a CLI pass never share a queue.
func (f Feed) lock() (func(), error) {
	fh, err := os.OpenFile(filepath.Join(f.StateDir, "hub-feed.lock"), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(fh.Fd()), syscall.LOCK_EX); err != nil {
		fh.Close()
		return nil, err
	}
	return func() { fh.Close() }, nil
}

func (f Feed) deliver(st *state, rep *Report, now time.Time) {
	hour := now.Add(-time.Hour).Unix()
	st.Sent = slices.DeleteFunc(st.Sent, func(t int64) bool { return t <= hour })
	if len(st.Queue) == 0 {
		return
	}
	perHour := f.PerHour
	if perHour <= 0 {
		perHour = 12
	}
	room := perHour - len(st.Sent)
	if f.Agent != nil {
		switch f.Agent.Status() {
		case AgentUp:
			if room <= 0 {
				rep.Held = "rate limit"
				return
			}
			f.flush(st, rep, now, "supervisor", room, f.Agent.Take)
			return
		case AgentStarting:
			rep.Held = "supervisor starting"
			return
		}
	} else if f.Standalone && st.CoreSeen > 0 && now.Sub(time.Unix(st.CoreSeen, 0)) < CoreFresh {
		rep.Held = "crow-core serve delivers the events"
		return
	}
	open := f.Hours.Open(now)
	if open && room <= 0 {
		rep.Held = "rate limit"
		return
	}
	target, err := "", error(nil)
	if f.Resolve != nil {
		target, err = f.Resolve()
	}
	if err != nil || target == "" {
		rep.Held = "no supervisor session"
		if !open {
			rep.Held = "outside work hours"
		}
		if err != nil {
			st.LastError = err.Error()
		}
		return
	}
	pid := 0
	if f.HubPid != nil {
		pid = f.HubPid(target)
	}
	send := func(lbl, text string) error { return f.Send(target, pid, lbl, text) }
	// A child event never goes into the launch it describes: it would wake it. It waits for the
	// supervisor (item_530). With no known hub launch, `cdx send` could pick any launch of the
	// account, and every child event of that account waits.
	var own, others []Event
	for _, e := range st.Queue {
		if e.Kind == Child && e.Account == target && (pid == 0 || e.LaunchPid == pid) {
			own = append(own, e)
		} else {
			others = append(others, e)
		}
	}
	if len(own) > 0 {
		st.Queue = others
		defer func() { st.Queue = append(own, st.Queue...) }()
		if len(others) == 0 {
			rep.Held = "child events wait for the supervisor"
			return
		}
	}
	if !open && !f.ownerActive(target, now) {
		// A child report answers a hub hand-off: it goes now, the rest waits for work hours.
		var reports, rest []Event
		for _, e := range st.Queue {
			if e.Kind == ChildReport {
				reports = append(reports, e)
			} else {
				rest = append(rest, e)
			}
		}
		rep.Held = "outside work hours"
		if len(reports) == 0 || room <= 0 {
			return
		}
		st.Queue = reports
		f.flush(st, rep, now, target, room, send)
		st.Queue = append(st.Queue, rest...)
		return
	}
	if room <= 0 {
		rep.Held = "rate limit"
		return
	}
	f.flush(st, rep, now, target, room, send)
}

// flush hands the queue to one sink: one message per event, one digest above Burst or the room left.
func (f Feed) flush(st *state, rep *Report, now time.Time, target string, room int, send func(label, text string) error) {
	rep.Target, st.LastTarget = target, target
	burst := f.Burst
	if burst == 0 {
		burst = 3
	}
	if len(st.Queue) > burst || len(st.Queue) > room {
		if err := send(label(Batch), digest(st.Queue)); err != nil {
			rep.Held, st.LastError = "send failed", err.Error()
			return
		}
		st.Sent = append(st.Sent, now.Unix())
		rep.Sent = append(rep.Sent, label(Batch))
		f.notify(st.Queue...)
		st.Queue = nil
		st.LastError = ""
		return
	}
	for len(st.Queue) > 0 {
		e := st.Queue[0]
		if err := send(label(e.Kind), e.Text); err != nil {
			rep.Held, st.LastError = "send failed", err.Error()
			return
		}
		st.Sent = append(st.Sent, now.Unix())
		rep.Sent = append(rep.Sent, label(e.Kind))
		f.notify(e)
		st.Queue = st.Queue[1:]
	}
	st.LastError = ""
}

// ownerActive says whether the owner wrote in target's hub session within the window.
func (f Feed) ownerActive(target string, now time.Time) bool {
	if f.OwnerSeen == nil {
		return false
	}
	seen, err := f.OwnerSeen(target)
	if err != nil || seen.IsZero() {
		return false
	}
	w := f.OwnerWindow
	if w <= 0 {
		w = 30 * time.Minute
	}
	return now.Sub(seen) < w
}

// HubActive returns an OwnerSeen that runs `crow-hub-active --session <target>` (bin of the hub).
func HubActive(script string) func(string) (time.Time, error) {
	return func(target string) (time.Time, error) {
		out, err := exec.Command(script, "--session", target).Output()
		if err != nil {
			return time.Time{}, fmt.Errorf("crow-hub-active: %v", err)
		}
		v := strings.TrimSpace(string(out))
		if v == "" {
			return time.Time{}, nil
		}
		return time.Parse(time.RFC3339Nano, v)
	}
}

func label(kind string) string { return "crow-core:" + kind }

// Triage is the line every message ends with: where the hub reads how to handle it.
const Triage = "Triage per runbooks/hub-events.md; owner-only actions still need the owner's OK."

func digest(q []Event) string {
	var b strings.Builder
	fmt.Fprintf(&b, "%d events:\n", len(q))
	for _, e := range q {
		fmt.Fprintf(&b, "- [%s] %s\n", e.Kind, e.Text)
	}
	b.WriteString(Triage)
	return b.String()
}

type runEvent struct {
	TS      string         `json:"ts"`
	Mission string         `json:"mission"`
	Type    string         `json:"type"`
	Data    map[string]any `json:"data"`
}

func str(m map[string]any, k string) string {
	if v, ok := m[k].(string); ok {
		return v
	}
	if v, ok := m[k].(float64); ok {
		return fmt.Sprint(v)
	}
	return ""
}

// runEvents reads runs-events.jsonl from off.
func (f Feed) runEvents(off int64) ([]Event, int64, error) {
	return f.tail("runs-events.jsonl", off, func(line []byte) (Event, bool) {
		var ev runEvent
		if json.Unmarshal(line, &ev) != nil || ev.Data == nil {
			return Event{}, false
		}
		return fromRun(ev)
	})
}

// sweepEvents reads sweep-findings.jsonl from off: {key, project, text, at} per finding.
func (f Feed) sweepEvents(off int64) ([]Event, int64, error) {
	return f.tail("sweep-findings.jsonl", off, func(line []byte) (Event, bool) {
		var e Event
		if json.Unmarshal(line, &e) != nil || e.Key == "" || e.Text == "" {
			return Event{}, false
		}
		e.Key, e.Kind = "sweep:"+e.Key, Sweep
		e.Text = strings.TrimSpace(e.Text) + " " + Triage
		return e, true
	})
}

// ChildTriage closes a child event: the supervisor unblocks it with crow-supervise (item_414).
const ChildTriage = "Unblock it with crow-supervise per runbooks/hub-events.md; owner-only actions still need the owner's OK."

// childEvents reads child-events.jsonl (bin/crow_children.py, item_414) from off: one line per
// child that turned waiting, failed, limit or idle.
func (f Feed) childEvents(off int64) ([]Event, int64, error) {
	return f.tail("child-events.jsonl", off, func(line []byte) (Event, bool) {
		var e Event
		if json.Unmarshal(line, &e) != nil || e.Key == "" || e.Text == "" {
			return Event{}, false
		}
		e.Key, e.Kind = "child:"+e.Key, Child
		e.Text = strings.TrimSpace(e.Text) + " " + ChildTriage
		return e, true
	})
}

// reportEvents reads child-reports.jsonl (`crow talk hub` while crow-core serves, item_436) from
// off: one line per report a child session sends to the hub.
func (f Feed) reportEvents(off int64) ([]Event, int64, error) {
	return f.tail("child-reports.jsonl", off, func(line []byte) (Event, bool) {
		var e Event
		if json.Unmarshal(line, &e) != nil || e.Key == "" || strings.TrimSpace(e.Text) == "" {
			return Event{}, false
		}
		e.Key, e.Kind = "report:"+e.Key, ChildReport
		from := e.Project
		if from == "" {
			from = "a child session"
		}
		e.Text = "Report from " + from + ": " + strings.TrimSpace(e.Text)
		return e, true
	})
}

// notify hands delivered child reports to Notify.
func (f Feed) notify(es ...Event) {
	if f.Notify == nil {
		return
	}
	for _, e := range es {
		if e.Kind == ChildReport {
			f.Notify(e)
		}
	}
}

// tail reads the JSONL file name from off and maps each line. A file shorter than off was
// replaced: read it whole.
func (f Feed) tail(name string, off int64, conv func([]byte) (Event, bool)) ([]Event, int64, error) {
	fh, err := os.Open(filepath.Join(f.StateDir, name))
	if errors.Is(err, os.ErrNotExist) {
		return nil, 0, nil
	}
	if err != nil {
		return nil, off, err
	}
	defer fh.Close()
	if fi, err := fh.Stat(); err == nil && fi.Size() < off {
		off = 0
	}
	if _, err := fh.Seek(off, io.SeekStart); err != nil {
		return nil, off, err
	}
	var out []Event
	r := bufio.NewReader(fh)
	for {
		line, err := r.ReadBytes('\n')
		if errors.Is(err, io.EOF) {
			return out, off, nil // a line without its newline is read next pass
		}
		if err != nil {
			return out, off, err
		}
		off += int64(len(line))
		if e, ok := conv(bytes.TrimSpace(line)); ok {
			out = append(out, e)
		}
	}
}

// shipping is ", N commits not pushed: Push or Keep local in Desk" (or not on main) for a run
// that ended with commits off its remote (item_391), else "".
func shipping(d map[string]any) string {
	count := func(k string) string {
		n, _ := d[k].(float64)
		if n == 1 {
			return "1 commit"
		}
		return fmt.Sprintf("%d commits", int(n))
	}
	unpushed, _ := d["unpushed"].(float64)
	unlanded, _ := d["unlanded"].(float64)
	if unpushed == 0 && unlanded == 0 {
		return ""
	}
	branch := str(d, "branch")
	// The notice names the button Desk shows for the run (item_499): a personal run lands, a
	// work run is pushed, then gets an MR.
	if str(d, "land") == "auto" {
		return ", " + count("unlanded") + " on " + branch + " will land after a review and the check: Keep on branch in Desk stops it"
	}
	if str(d, "scope") == "personal" {
		k := "unlanded"
		if unpushed > unlanded {
			k = "unpushed"
		}
		return ", ready to land: " + count(k) + " on " + branch + ": Land on main or Keep on branch in Desk"
	}
	if unpushed > 0 {
		return ", " + count("unpushed") + " not pushed: Push or Keep local in Desk"
	}
	return ", " + count("unlanded") + " pushed on " + branch + ", no MR yet: Open MR in Desk"
}

// fromRun maps a crow-runs event to a hub event. run.running (dispatch), run.stuck (after
// run.stalled) and the bookkeeping events are not hub events.
func fromRun(ev runEvent) (Event, bool) {
	rid := str(ev.Data, "run_id")
	short := rid[:min(8, len(rid))]
	proj := str(ev.Data, "project")
	name := str(ev.Data, "label")
	if name == "" {
		name = "run " + short
	}
	who := strings.TrimPrefix(proj+": "+name, ": ")
	e := Event{Project: proj, At: ev.TS}
	class, cause, follow := str(ev.Data, "class"), str(ev.Data, "cause"), ev.Data["follow_up"] == true
	if class != "" && class != "limit" && ev.Type != "run.signal" { // a failure with its class and path (item_531)
		e.Kind, e.Key = RunFinished, "run:"+rid+":"+strings.TrimPrefix(ev.Type, "run.")
		e.Text = fmt.Sprintf("%s failed: %s, %s (run %s, report: crow runs report %s).", who, class, cause, short, short)
		switch str(ev.Data, "route") {
		case "code", "inbox": // code reran it or asked the owner: only a cause that came back needs an agent
			if !follow {
				return Event{}, false
			}
			e.Text += " Code took its path; nothing to repair."
		default:
			e.Text += fmt.Sprintf(" Repair it once: crow-supervise repair-run --id %s --text \"<fix or answer>\"."+
				" A question outside your rules goes to the owner instead (crow ask post --child %s).", short, rid)
		}
		if follow {
			e.Text += " Same cause twice within a week: write one follow-up Logics item for it."
		}
		e.Text += " " + Triage
		return e, true
	}
	switch ev.Type {
	case "run.limit_held":
		e.Kind, e.Key = Limit, "limit-held:"+rid
		e.Text = fmt.Sprintf("%s hit a usage limit and was %s (run %s). %s", who, str(ev.Data, "reason"), short, Triage)
	case "run.done", "run.failed", "run.budget", "run.stopped":
		st := strings.TrimPrefix(ev.Type, "run.")
		e.Kind, e.Key = RunFinished, "run:"+rid+":"+st
		e.Text = fmt.Sprintf("%s finished %s%s (run %s). Report: crow runs report %s. %s", who, st, shipping(ev.Data), short, short, Triage)
	case "run.limit":
		e.Kind, e.Key = Limit, "limit:"+rid
		e.Text = fmt.Sprintf("%s hit a usage limit (run %s); crow-runs requeues it per its limit policy. %s", who, short, Triage)
	case "run.signal":
		idx := str(ev.Data, "index")
		e.Kind, e.Key = Signal, "signal:"+rid+":"+idx
		e.Text = fmt.Sprintf("%s raised %s: %s (run %s, still running). %s", who, str(ev.Data, "level"),
			strings.Join(strings.Fields(str(ev.Data, "text")), " "), short, Triage)
	case "run.stalled":
		e.Kind, e.Key = Stall, "stall:"+rid
		e.Text = fmt.Sprintf("%s stalled (%s) and was stopped (run %s). %s", who, str(ev.Data, "reason"), short, Triage)
	default:
		return Event{}, false
	}
	return e, true
}

type mrRow struct {
	Project  string `json:"project"`
	Repo     string `json:"repo"`
	Ref      string `json:"ref"`
	Title    string `json:"title"`
	Role     string `json:"role"`
	URL      string `json:"url"`
	Open     int    `json:"threads_open"`
	Resolved int    `json:"threads_resolved"`
}

// reviewEvents compares the review thread count of each MR the owner authored with the last
// pass. An MR seen for the first time sets its count without an event. seen is updated.
func (f Feed) reviewEvents(seen map[string]int, now time.Time) []Event {
	b, err := os.ReadFile(filepath.Join(f.StateDir, "mrs.json"))
	if err != nil {
		return nil
	}
	var doc struct {
		MRs []mrRow `json:"mrs"`
	}
	if json.Unmarshal(b, &doc) != nil {
		return nil
	}
	var out []Event
	live := map[string]bool{}
	for _, m := range doc.MRs {
		if m.Role != "AUTHOR" {
			continue
		}
		key := m.Repo + m.Ref
		live[key] = true
		n := m.Open + m.Resolved
		prev, ok := seen[key]
		seen[key] = n
		if !ok || n <= prev {
			continue
		}
		word := "thread"
		if n-prev > 1 {
			word = "threads"
		}
		out = append(out, Event{Kind: Review, Key: fmt.Sprintf("review:%s:%d", key, n), Project: m.Project,
			At: now.Format(time.RFC3339),
			Text: fmt.Sprintf("%d new review %s on your MR %s %s \"%s\" (%d open). Fix with the review-threads skill in a %s session. %s",
				n-prev, word, m.Project, m.Ref, m.Title, m.Open, m.Project, Triage)})
	}
	for k := range seen {
		if !live[k] {
			delete(seen, k) // merged or closed
		}
	}
	return out
}

// CdxResolve runs `cdx vision --resolve`.
func CdxResolve() (string, error) {
	out, err := exec.Command("cdx", "vision", "--resolve").Output()
	if err != nil {
		return "", fmt.Errorf("cdx vision --resolve: %v", err)
	}
	return strings.TrimSpace(string(out)), nil
}

// HubPid returns a Feed.HubPid that runs `crow-talk hub-pid <target>` (bin of the hub).
func HubPid(script string) func(string) int {
	return func(target string) int {
		out, err := exec.Command(script, "hub-pid", target).Output()
		if err != nil {
			return 0
		}
		pid, err := strconv.Atoi(strings.TrimSpace(string(out)))
		if err != nil {
			return 0
		}
		return pid
	}
}

// CdxSendArgs is the argv of CdxSend after cdx.
func CdxSendArgs(session string, pid int, label string) []string {
	args := []string{"send", session}
	if pid > 0 {
		args = append(args, "--pid", strconv.Itoa(pid))
	}
	return append(args, "--from", label, "--stdin")
}

// CdxSend runs `cdx send <session> [--pid <pid>] --from <label> --stdin` with text on stdin.
func CdxSend(session string, pid int, label, text string) error {
	cmd := exec.Command("cdx", CdxSendArgs(session, pid, label)...)
	cmd.Stdin = strings.NewReader(text)
	var out bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &out
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("cdx send: %v: %s", err, strings.TrimSpace(out.String()))
	}
	return nil
}
