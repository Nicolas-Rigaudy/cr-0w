package mission

// Run signals (item_336, item_457). They never reach the inbox: the inbox holds only asks that
// wait on an owner answer. The open question of an ended run becomes such an ask (runask.go).
// A signal shows on its run (run report, ops lane); the hub feed carries it too.
//
// A background run writes blocked, question or warning lines to $CDX_SIGNAL_FILE (bin/crow-signal).
// crow-runs polls cdx and stores each new one once in local/state/run-signals.jsonl
// ({run_id, index, level, text, at, project, label, mission}). Each stored signal is an inbox
// signal keeps the id signal:<run id>:<index> for the hide action. Hiding one adds its <run id>:<index> to
// run-signals-hidden.json, the file `crow runs signals --hide` writes. The run never waits on
// the row: answering back into the run is out of scope.
//
// A question closes on its own (item_457) when its run has ended (crow-runs writes the run id to
// run-signals-ended.json) or when a crow ask of the same project naming the same Logics item
// was answered after it.

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"crow-core/contract"
)

// SignalPrefix starts the inbox row id of a run signal.
const SignalPrefix = "signal:"

// Signal is one stored run signal.
type Signal struct {
	RunID   string `json:"run_id"`
	Index   int    `json:"index"`
	Level   string `json:"level"`
	Text    string `json:"text"`
	At      any    `json:"at"`
	Project string `json:"project"`
	Label   string `json:"label"`
	Mission string `json:"mission"`
	Item    string `json:"logics_ref"` // the item its run was linked to
}

func (env Env) signalsFile() string { return filepath.Join(env.SignalsDir, "run-signals.jsonl") }
func (env Env) signalsHiddenFile() string {
	return filepath.Join(env.SignalsDir, "run-signals-hidden.json")
}
func (env Env) signalsEndedFile() string {
	return filepath.Join(env.SignalsDir, "run-signals-ended.json")
}

func (s Signal) key() string { return s.RunID + ":" + strconv.Itoa(s.Index) }

// created is the signal time as RFC 3339; cdx gives ISO text or epoch seconds.
func (s Signal) created() string {
	switch v := s.At.(type) {
	case string:
		if t, err := time.Parse(time.RFC3339, v); err == nil {
			return t.Format(time.RFC3339)
		}
		if f, err := strconv.ParseFloat(v, 64); err == nil {
			return time.Unix(int64(f), 0).Format(time.RFC3339)
		}
		return v
	case float64:
		return time.Unix(int64(v), 0).Format(time.RFC3339)
	}
	return ""
}

// Signals reads the stored run signals, oldest first. Unreadable lines are skipped.
func (env Env) Signals() ([]Signal, error) {
	if env.SignalsDir == "" {
		return nil, nil
	}
	b, err := os.ReadFile(env.signalsFile())
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	out := []Signal{}
	for _, l := range strings.Split(string(b), "\n") {
		var s Signal
		if strings.TrimSpace(l) == "" || json.Unmarshal([]byte(l), &s) != nil || s.RunID == "" {
			continue
		}
		out = append(out, s)
	}
	return out, nil
}

func (env Env) hiddenSignals() (map[string]bool, error) {
	b, err := os.ReadFile(env.signalsHiddenFile())
	if errors.Is(err, os.ErrNotExist) {
		return map[string]bool{}, nil
	}
	if err != nil {
		return nil, err
	}
	var ids []string
	if json.Unmarshal(b, &ids) != nil {
		return map[string]bool{}, nil
	}
	out := map[string]bool{}
	for _, id := range ids {
		out[id] = true
	}
	return out, nil
}

// signalRow is the signal as an inbox row: blocked and question need the owner, warning is fyi.
// A closed signal (closedAt set) is answered at that time.
func signalRow(s Signal, hidden bool, closedAt string) contract.InboxItem {
	typ, blocking := "fyi", false
	if s.Level == "blocked" || s.Level == "question" {
		typ, blocking = "needs-input", true
	}
	label := s.Label
	if label == "" {
		label = s.RunID[:min(8, len(s.RunID))]
	}
	it := contract.InboxItem{ID: SignalPrefix + s.key(), Kind: "signal", Project: s.Project, Type: typ,
		Source: "signal", File: "run-signals.jsonl",
		Ask:   label + ": " + s.Level + ": " + strings.Join(strings.Fields(s.Text), " "),
		Verbs: []string{"ok"}, Blocking: blocking, Artifacts: []string{}, State: "open", Created: s.created()}
	if hidden {
		it.State = "dropped"
	} else if closedAt != "" {
		it.State, it.Answered = "answered", &closedAt
	}
	if r := []rune(it.Ask); len(r) > askMax {
		it.Ask = string(r[:askMax-1]) + "…"
	}
	return it
}

// RunSignals lists the stored signals by run id, oldest first, with the full text. A signal is
// open until hidden, its run ended or (a question) a matching ask was answered.
func (env Env) RunSignals() (map[string][]contract.RunSignal, error) {
	ss, err := env.Signals()
	if err != nil || len(ss) == 0 {
		return map[string][]contract.RunSignal{}, err
	}
	hidden, err := env.hiddenSignals()
	if err != nil {
		return nil, err
	}
	ended, err := env.endedRuns()
	if err != nil {
		return nil, err
	}
	asks, err := env.ListAsks()
	if err != nil {
		return nil, err
	}
	out := map[string][]contract.RunSignal{}
	for _, s := range ss {
		open := !hidden[s.key()] && signalClosed(s, ended, asks) == ""
		out[s.RunID] = append(out[s.RunID], contract.RunSignal{Run: s.RunID, Index: s.Index, Level: s.Level,
			Text: parseQuestion(s.Text).Text, At: s.created(), Open: open})
	}
	return out, nil
}

// HideSignal drops the signal row id (signal:<run id>:<index>) from the inbox.
func (env Env) HideSignal(id, surface string) (contract.InboxItem, error) {
	if err := checkSurface(surface); err != nil {
		return contract.InboxItem{}, err
	}
	key := strings.TrimPrefix(id, SignalPrefix)
	ss, err := env.Signals()
	if err != nil {
		return contract.InboxItem{}, err
	}
	i := slices.IndexFunc(ss, func(s Signal) bool { return s.key() == key })
	if i < 0 {
		return contract.InboxItem{}, failf(ErrNotFound, "no signal %q", id)
	}
	hidden, err := env.hiddenSignals()
	if err != nil {
		return contract.InboxItem{}, err
	}
	if hidden[key] {
		return signalRow(ss[i], true, ""), failf(ErrConflict, "%s is dropped", id)
	}
	hidden[key] = true
	ids := make([]string, 0, len(hidden))
	for k := range hidden {
		ids = append(ids, k)
	}
	slices.Sort(ids)
	b, _ := json.Marshal(ids)
	if err := os.MkdirAll(env.SignalsDir, 0o755); err != nil {
		return contract.InboxItem{}, err
	}
	tmp := env.signalsHiddenFile() + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return contract.InboxItem{}, err
	}
	if err := os.Rename(tmp, env.signalsHiddenFile()); err != nil {
		return contract.InboxItem{}, err
	}
	return signalRow(ss[i], true, ""), nil
}

// endedRuns reads run-signals-ended.json: run id to the time crow-runs saw it ended.
func (env Env) endedRuns() (map[string]string, error) {
	b, err := os.ReadFile(env.signalsEndedFile())
	if errors.Is(err, os.ErrNotExist) {
		return map[string]string{}, nil
	}
	if err != nil {
		return nil, err
	}
	out := map[string]string{}
	if json.Unmarshal(b, &out) != nil {
		return map[string]string{}, nil
	}
	return out, nil
}

var itemRef = regexp.MustCompile(`(?i)\bitem[ _]0*(\d+)`)

// itemsOf lists the Logics item numbers a text names ("item_416", "item 416").
func itemsOf(text string) []string {
	out := []string{}
	for _, m := range itemRef.FindAllStringSubmatch(text, -1) {
		if !slices.Contains(out, m[1]) {
			out = append(out, m[1])
		}
	}
	return out
}

func parseAt(v string) (time.Time, bool) {
	t, err := time.Parse(time.RFC3339, v)
	return t, err == nil
}

// signalClosed is when a signal closed: its run's end, else the answer time of a crow ask of
// the same project naming one of its items and answered after it. Empty: open.
func signalClosed(s Signal, ended map[string]string, asks []Ask) string {
	if at, ok := ended[s.RunID]; ok {
		if at == "" {
			at = s.created()
		}
		return at
	}
	items := itemsOf(s.Label + " " + s.Text)
	at, ok := parseAt(s.created())
	if len(items) == 0 || !ok {
		return ""
	}
	for _, a := range asks {
		if a.State != "answered" || a.Answered == nil || a.Project != s.Project {
			continue
		}
		t, ok := parseAt(*a.Answered)
		if !ok || t.Before(at) {
			continue
		}
		for _, n := range itemsOf(a.Title + " " + a.Question) {
			if slices.Contains(items, n) {
				return *a.Answered
			}
		}
	}
	return ""
}
