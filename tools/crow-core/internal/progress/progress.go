// Package progress watches every live session and run between ticks (item_531): a session held on a
// prompt or a question, work that stopped, a build without commits, a run that ended without a
// receipt, a session that raises too many notices. It reads the dispatch rows core already keeps
// (`crow-runs json`), so interactive sessions and unattended drivers count like background runs.
package progress

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"crow-core/internal/push"
)

const (
	StateFile    = "progress-watch.json"
	FindingsFile = "sweep-findings.jsonl" // the hub feed sends each line to the supervisor

	HeldAfter     = 10 * time.Minute // a prompt nobody answered for this long
	StallAfter    = 20 * time.Minute // a run without output; with the tick it is flagged within 30
	CommitAfter   = 90 * time.Minute // a build run without a new commit
	OwnerAway     = 10 * time.Minute // the owner typed in the session more recently: they have it in hand
	ReceiptAfter  = 10 * time.Minute // after a run ended
	receiptWindow = 24 * time.Hour
	NoticeMax     = 3 // notices of one session in an hour; one more is a flag
)

// Kinds of a finding.
const (
	Held    = "held"
	Stalled = "stalled"
	Commits = "no-commit"
	Receipt = "no-receipt"
	Notices = "notices"
)

// Finding is one flag. Its JSON is a line of FindingsFile.
type Finding struct {
	Key     string `json:"key"`
	Kind    string `json:"kind"`
	Project string `json:"project"`
	Text    string `json:"text"`
	At      string `json:"at"`
	title   string
}

// Watch runs one pass over the dispatch rows. Post puts a held session in the Inbox and answers the
// ask id (prompt is the ref of its permission prompt, "" for another wait); Drop closes that ask once the session moves again. Notice tells the owner on the desktop.
type Watch struct {
	StateDir string
	Now      func() time.Time
	Post     func(title, summary, question, project, prompt string) (string, error)
	Drop     func(id string) error
	Notice   func(title, text string)
}

type mark struct {
	Newest string    `json:"newest"`
	At     time.Time `json:"at"`
}

type state struct {
	Held    map[string]string    `json:"held"`    // session -> ask id
	Commits map[string]mark      `json:"commits"` // run -> its newest commit and when the watch first saw it
	Told    map[string]time.Time `json:"told"`    // finding key -> when it was raised
}

// Pass raises what is new and returns it. State is saved even when one route failed: a failed ask is
// tried again at the next pass and nothing else repeats.
func (w Watch) Pass(rows map[string]any) ([]Finding, error) {
	st, bad, err := w.load()
	if err == nil {
		err = w.save(st) // a state that cannot be written would raise the same asks at every tick
	}
	if err != nil {
		return nil, errors.Join(bad, err)
	}
	now := w.Now()
	var out []Finding
	errs := []error{bad}
	live, stalled := map[string]bool{}, map[string]bool{}
	for _, a := range list(rows, "agents") {
		id := or(str(a, "run_id"), str(a, "session_id"), "pid-"+str(a, "pid"))
		live[id] = true
		if why, ok := heldOn(a); ok && idle(a) >= HeldAfter {
			if _, asked := st.Held[id]; asked {
				live["held:"+id] = true
				continue
			}
			if ownerThere(a) {
				continue
			}
			f := heldFinding(a, id, why, now)
			ask, err := w.Post(f.title, f.Text, "Can you answer it in Desk? This row closes when the session moves again.", f.Project, promptRef(a))
			if err != nil {
				errs = append(errs, fmt.Errorf("held session %s: %w", id, err))
				continue
			}
			st.Held[id], live["held:"+id] = ask, true
			w.Notice(f.title, f.Text)
			out = append(out, f)
			continue
		}
		if f, ok := stallFinding(a, id, now); ok {
			stalled[f.Key] = true
			if _, told := st.Told[f.Key]; !told {
				w.Notice("Work stalled", f.Text)
				out = append(out, st.tell(f, now))
			}
		}
		if f, ok := st.commitFinding(a, id, now); ok {
			out = append(out, st.tell(f, now))
		}
	}
	for id, ask := range st.Held {
		if live["held:"+id] {
			continue
		}
		if err := w.Drop(ask); err != nil {
			errs = append(errs, fmt.Errorf("close ask %s: %w", ask, err))
			continue
		}
		delete(st.Held, id)
	}
	for id := range st.Commits {
		if !live[id] {
			delete(st.Commits, id)
		}
	}
	ended, err := w.receiptFindings(rows, now)
	errs = append(errs, err)
	noisy, err := w.noticeFindings(now)
	errs = append(errs, err)
	for _, f := range append(ended, noisy...) {
		if _, told := st.Told[f.Key]; !told {
			out = append(out, st.tell(f, now))
		}
	}
	for k, at := range st.Told {
		if strings.HasPrefix(k, Stalled+":") && !stalled[k] || now.Sub(at) > 2*receiptWindow {
			delete(st.Told, k) // it moved again: a new stall is a new flag
		}
	}
	errs = append(errs, w.append(out), w.save(st))
	return out, errors.Join(errs...)
}

// heldOn says what a session waits on. A finished turn at its prompt (idle_prompt) waits on nobody.
func heldOn(a map[string]any) (string, bool) {
	if str(a, "kind") != "session" {
		return "", false
	}
	why := str(a, "state_reason")
	switch str(a, "state") {
	case "waiting":
		if why == "idle_prompt" {
			return "", false
		}
		if why == "permission_prompt" || a["prompt"] != nil {
			return "a permission prompt", true
		}
		return "an answer", true
	case "setup":
		return "a first-run dialog", true
	case "failed":
		return "a failed turn (" + or(why, "no reason given") + ")", true
	}
	return "", false
}

// promptRef names the permission prompt whose own phone notice already went out, "" without one.
func promptRef(a map[string]any) string {
	p, _ := a["prompt"].(map[string]any)
	if str(p, "id") == "" || str(a, "pid") == "" {
		return ""
	}
	return push.PromptRef(str(a, "pid"), str(p, "id"))
}

// ownerThere is true while the owner uses the session. An attached terminal alone says nothing: a driver
// left open overnight is attached too.
func ownerThere(a map[string]any) bool {
	s, ok := a["owner_input_s"].(float64)
	return ok && time.Duration(s)*time.Second < OwnerAway
}

func heldFinding(a map[string]any, id, why string, now time.Time) Finding {
	name := name(a)
	since := now.Add(-idle(a)).Local().Format("02/01 15:04")
	text := fmt.Sprintf("%s (account %s) has waited on %s since %s. Nothing runs there until it is answered. Open it in Desk: /desk/%s.",
		name, or(str(a, "account"), "?"), why, since, str(a, "pid"))
	if t := str(a, "tmux"); t != "" {
		text += " In a terminal: tmux attach -t " + t + "."
	}
	return Finding{Key: Held + ":" + id, Kind: Held, Project: str(a, "project"), Text: text,
		At: now.Format(time.RFC3339), title: clip("Session held: "+name, 80)}
}

func stallFinding(a map[string]any, id string, now time.Time) (Finding, bool) {
	run := str(a, "kind") == "run"
	flagged := a["stalled"] == true
	if !flagged && !(run && idle(a) >= StallAfter) {
		return Finding{}, false
	}
	why := or(str(a, "stall_reason"), "no output")
	text := fmt.Sprintf("%s (account %s) has stalled: %s, last activity %d minutes ago.",
		name(a), or(str(a, "account"), "?"), why, int(idle(a).Minutes()))
	if run {
		text += fmt.Sprintf(" Read `crow runs report %s`; stop it with `crow runs stop %s` when it is stuck.", short(id), short(id))
	}
	return Finding{Key: Stalled + ":" + id, Kind: Stalled, Project: str(a, "project"), Text: text, At: now.Format(time.RFC3339)}, true
}

// commitFinding flags a build run once per commit it has been sitting on.
func (st *state) commitFinding(a map[string]any, id string, now time.Time) (Finding, bool) {
	if str(a, "kind") != "run" || str(a, "run_kind") != "build" {
		return Finding{}, false
	}
	newest := ""
	if cs, _ := a["commits"].([]any); len(cs) > 0 {
		newest, _ = cs[0].(string)
	}
	m, seen := st.Commits[id]
	if !seen || m.Newest != newest {
		m = mark{Newest: newest, At: now}
		if at, err := time.Parse(time.RFC3339, str(a, "started_at")); err == nil && newest == "" {
			m.At = at
		}
		st.Commits[id] = m
	}
	hash, _, _ := strings.Cut(newest, " ")
	f := Finding{Key: Commits + ":" + id + ":" + hash, Kind: Commits, Project: str(a, "project"), At: now.Format(time.RFC3339),
		Text: fmt.Sprintf("%s has run %d minutes without a new commit. Read its last actions (`crow runs report %s`) before you act.",
			name(a), int(now.Sub(m.At).Minutes()), short(id))}
	_, told := st.Told[f.Key]
	return f, !told && now.Sub(m.At) >= CommitAfter
}

// receiptFindings are the runs that ended without a receipt: the process that watches a run died, so
// its failure was not classed and its limit was not requeued. The core settles its own mission runs
// (core_settled): they have no watcher and get no receipt.
func (w Watch) receiptFindings(rows map[string]any, now time.Time) ([]Finding, error) {
	b, err := os.ReadFile(filepath.Join(w.StateDir, "receipts.jsonl"))
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	var out []Finding
	for _, r := range list(rows, "finished") {
		id := str(r, "run_id")
		at, err := time.Parse(time.RFC3339, str(r, "ended_at"))
		if err != nil || id == "" || str(r, "label") == "" || str(r, "account") == "" || str(r, "superseded_by") != "" || r["core_settled"] == true {
			continue
		}
		if ago := now.Sub(at); ago < ReceiptAfter || ago > receiptWindow || bytes.Contains(b, []byte(id)) {
			continue
		}
		out = append(out, Finding{Key: Receipt + ":" + id, Kind: Receipt, Project: str(r, "project"), At: now.Format(time.RFC3339),
			Text: fmt.Sprintf("%s ended %s without a receipt: its watcher died. `crow-runs notify %s` classes and records it.",
				name(r), or(str(r, "status"), "?"), id)})
	}
	return out, nil
}

// noticeFindings counts what each session or run raised in the last hour. A finished turn (idle) asks nothing.
func (w Watch) noticeFindings(now time.Time) ([]Finding, error) {
	type who struct{ id, project string }
	count := map[who]int{}
	add := func(at, id, project string) {
		if t, err := time.Parse(time.RFC3339, at); err == nil && id != "" && now.Sub(t) < time.Hour && !t.After(now) {
			count[who{id, project}]++
		}
	}
	err := errors.Join(
		lines(filepath.Join(w.StateDir, "child-events.jsonl"), func(m map[string]any) {
			if str(m, "state") != "idle" {
				add(str(m, "at"), str(m, "child"), str(m, "project"))
			}
		}),
		lines(filepath.Join(w.StateDir, "run-signals.jsonl"), func(m map[string]any) {
			add(str(m, "at"), str(m, "run_id"), str(m, "project"))
		}))
	var out []Finding
	for k, n := range count {
		if n <= NoticeMax {
			continue
		}
		out = append(out, Finding{Key: Notices + ":" + k.id + ":" + now.UTC().Format("2006-01-02T15"), Kind: Notices, Project: k.project,
			At:   now.Format(time.RFC3339),
			Text: fmt.Sprintf("%s: %s raised %d notices in an hour. Find what makes it repeat before you answer the next one.", k.project, k.id, n)})
	}
	return out, err
}

func (st *state) tell(f Finding, now time.Time) Finding {
	st.Told[f.Key] = now
	return f
}

// load reads the state. A file that does not parse is set aside and the watch starts empty: bad says so.
func (w Watch) load() (st *state, bad, err error) {
	st = &state{}
	p := filepath.Join(w.StateDir, StateFile)
	b, err := os.ReadFile(p)
	if err == nil {
		if perr := json.Unmarshal(b, st); perr != nil {
			st = &state{}
			aside := p + ".bad-" + w.Now().UTC().Format("20060102T150405")
			bad = fmt.Errorf("%s does not parse (%w): set aside as %s, starting empty", StateFile, perr, filepath.Base(aside))
			err = os.Rename(p, aside)
		}
	} else if errors.Is(err, fs.ErrNotExist) {
		err = nil
	}
	if st.Held == nil {
		st.Held = map[string]string{}
	}
	if st.Commits == nil {
		st.Commits = map[string]mark{}
	}
	if st.Told == nil {
		st.Told = map[string]time.Time{}
	}
	return st, bad, err
}

func (w Watch) save(st *state) error {
	b, err := json.Marshal(st)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(w.StateDir, 0o700); err != nil {
		return err
	}
	p := filepath.Join(w.StateDir, StateFile)
	if err := os.WriteFile(p+".tmp", b, 0o600); err != nil {
		return err
	}
	return os.Rename(p+".tmp", p)
}

// append hands the findings to the supervisor. A held session is the owner's: it has its ask.
func (w Watch) append(found []Finding) error {
	var b bytes.Buffer
	for _, f := range found {
		if f.Kind != Held {
			line, _ := json.Marshal(f)
			b.Write(append(line, '\n'))
		}
	}
	if b.Len() == 0 {
		return nil
	}
	fh, err := os.OpenFile(filepath.Join(w.StateDir, FindingsFile), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = fh.Write(b.Bytes())
	return errors.Join(err, fh.Close())
}

func lines(path string, each func(map[string]any)) error {
	fh, err := os.Open(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer fh.Close()
	sc := bufio.NewScanner(fh)
	sc.Buffer(nil, 1<<20)
	for sc.Scan() {
		var m map[string]any
		if json.Unmarshal(sc.Bytes(), &m) == nil {
			each(m)
		}
	}
	return sc.Err()
}

func list(m map[string]any, k string) []map[string]any {
	raw, _ := m[k].([]any)
	out := make([]map[string]any, 0, len(raw))
	for _, r := range raw {
		if row, ok := r.(map[string]any); ok {
			out = append(out, row)
		}
	}
	return out
}

func str(m map[string]any, k string) string {
	switch v := m[k].(type) {
	case string:
		return v
	case float64:
		return fmt.Sprintf("%.0f", v)
	}
	return ""
}

func or(vals ...string) string {
	for _, v := range vals {
		if v != "" {
			return v
		}
	}
	return ""
}

func idle(a map[string]any) time.Duration {
	s, _ := a["last_activity_s"].(float64)
	return time.Duration(s) * time.Second
}

func name(a map[string]any) string {
	n := strings.Join(strings.Fields(or(str(a, "title"), str(a, "label"), str(a, "tmux"), "a session")), " ")
	if p := str(a, "project"); p != "" && !strings.HasPrefix(n, p) {
		n = p + ": " + n
	}
	return n
}

func short(id string) string { return id[:min(8, len(id))] }

func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return s
}
