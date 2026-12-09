package mission

// Run signals as inbox rows (item_336): questions only, the hub feed carries the rest.
//
// A background run writes blocked, question or warning lines to $CDX_SIGNAL_FILE (bin/crow-signal).
// crow-runs polls cdx and stores each new one once in local/state/run-signals.jsonl
// ({run_id, index, level, text, at, project, label, mission}). Each stored signal is an inbox
// row (id signal:<run id>:<index>). Hiding one adds its <run id>:<index> to
// run-signals-hidden.json, the file `crow runs signals --hide` writes. The run never waits on
// the row: answering back into the run is out of scope.

import (
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"os"
	"path/filepath"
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
}

func (env Env) signalsFile() string { return filepath.Join(env.SignalsDir, "run-signals.jsonl") }
func (env Env) signalsHiddenFile() string {
	return filepath.Join(env.SignalsDir, "run-signals-hidden.json")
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

// SignalsStamp changes when a signal is stored or hidden.
func (env Env) SignalsStamp() (string, error) {
	if env.SignalsDir == "" {
		return "", nil
	}
	h := fnv.New64a()
	for _, f := range []string{env.signalsFile(), env.signalsHiddenFile()} {
		if fi, err := os.Stat(f); err == nil {
			fmt.Fprintf(h, "%s:%d:%d;", f, fi.Size(), fi.ModTime().UnixNano())
		}
	}
	return strconv.FormatUint(h.Sum64(), 16), nil
}

// signalRow is the signal as an inbox row: blocked and question need the owner, warning is fyi.
func signalRow(s Signal, hidden bool) contract.InboxItem {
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
	}
	if r := []rune(it.Ask); len(r) > askMax {
		it.Ask = string(r[:askMax-1]) + "…"
	}
	return it
}

func (env Env) signalRows(all bool) ([]contract.InboxItem, error) {
	ss, err := env.Signals()
	if err != nil || len(ss) == 0 {
		return []contract.InboxItem{}, err
	}
	hidden, err := env.hiddenSignals()
	if err != nil {
		return nil, err
	}
	out := []contract.InboxItem{}
	for _, s := range ss {
		if s.Level != "question" {
			continue // only questions reach the inbox; blocked and warning go to the hub feed
		}
		if it := signalRow(s, hidden[s.key()]); all || it.State == "open" {
			out = append(out, it)
		}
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
		return signalRow(ss[i], true), failf(ErrConflict, "%s is dropped", id)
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
	return signalRow(ss[i], true), nil
}
