// Package loopwatch spots a session that fills and summarises in a loop (item_506).
//
// Every pass reads what the live Claude transcripts gained since the last one and keeps the time
// of each summary (a compact_boundary line). A session with Rule.Summaries of them within
// Rule.Within is reported once, with the tool outputs that filled it. The package only reads
// transcripts: it never stops a session or writes to it.
package loopwatch

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"gopkg.in/yaml.v3"
)

// PolicyFile is where the thresholds live, under CROW_HOME.
const PolicyFile = "local/policy.yaml"

// StateName is the file of sessions already reported, under the state dir.
const StateName = "loop-notices.json"

// keepSeen is how long a reported session is remembered.
const keepSeen = 30 * 24 * time.Hour

// topOutputs is how many output kinds a notice names.
const topOutputs = 3

// Rule is what counts as a loop.
type Rule struct {
	Off       bool
	Summaries int
	Within    time.Duration
}

// DefaultRule is 3 summaries in 60 minutes.
var DefaultRule = Rule{Summaries: 3, Within: time.Hour}

// LoadRule reads the loop_notice block of the policy file. A missing file, block or key keeps the
// default; other blocks are not its business. A bad value returns the default with the error.
func LoadRule(path string) (Rule, error) {
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return DefaultRule, nil
	}
	if err != nil {
		return DefaultRule, err
	}
	var f struct {
		Loop struct {
			Off       bool           `yaml:"off"`
			Summaries *int           `yaml:"summaries"`
			Within    *time.Duration `yaml:"within"`
		} `yaml:"loop_notice"`
	}
	if err := yaml.Unmarshal(b, &f); err != nil {
		return DefaultRule, fmt.Errorf("%s: %w", path, err)
	}
	r := DefaultRule
	r.Off = f.Loop.Off
	if v := f.Loop.Summaries; v != nil {
		r.Summaries = *v
	}
	if v := f.Loop.Within; v != nil {
		r.Within = *v
	}
	if r.Summaries < 2 || r.Within <= 0 {
		return DefaultRule, fmt.Errorf("%s: loop_notice: want summaries of 2 or more and a positive within", path)
	}
	return r, nil
}

// Output is what one kind of tool put in the session, in tokens (characters / 4).
type Output struct {
	Kind   string
	Tokens int
}

// Notice is one looping session.
type Notice struct {
	Session   string // session id; a subagent reports under its parent
	Subagent  bool
	Account   string // the cdx profile that holds the transcript
	Cwd       string
	Summaries int
	Span      time.Duration // from the first of them to the last
	Outputs   []Output      // largest first
}

// Where names the checkout from the session's cwd: "repo", or "repo (branch)" in a <repo>.wt worktree.
func (n Notice) Where() string {
	if n.Cwd == "" {
		return "unknown project"
	}
	dir, base := filepath.Split(filepath.Clean(n.Cwd))
	if repo, ok := strings.CutSuffix(filepath.Base(dir), ".wt"); ok {
		return repo + " (" + base + ")"
	}
	return base
}

// Text is the notice in one line. name is what core calls the session, empty when it has none.
func (n Notice) Text(name string) string {
	if name == "" {
		name = n.Where()
	}
	what := "session"
	if n.Subagent {
		what = "a subagent of session"
	}
	s := fmt.Sprintf("%s, %s %s on %s: %d summaries in %d minutes.", name, what,
		n.Session[:min(8, len(n.Session))], n.Account, n.Summaries, int(n.Span.Round(time.Minute)/time.Minute))
	var out []string
	for _, o := range n.Outputs {
		out = append(out, fmt.Sprintf("%s %.1fk", o.Kind, float64(o.Tokens)/1000))
	}
	if len(out) > 0 {
		s += " Largest outputs in tokens: " + strings.Join(out, ", ") + "."
	}
	return s
}

// Watch keeps the read position and the recent summaries of each live transcript. Not safe for
// concurrent passes.
type Watch struct {
	Profiles string // <cdx home>/profiles
	StateDir string
	Now      func() time.Time

	files map[string]*file
	seen  map[string]time.Time // reported sessions, nil until loaded
}

type file struct {
	offset int64
	at     []time.Time // summaries, oldest first
}

// Pass reads the new lines and returns the sessions that loop and were not reported before.
// Each is saved as reported before it is returned, so a restart never repeats one.
func (w *Watch) Pass(r Rule) ([]Notice, error) {
	if r.Off {
		return nil, nil
	}
	if err := w.load(); err != nil {
		return nil, err
	}
	now := w.Now()
	if w.files == nil {
		w.files = map[string]*file{}
	}
	var out []Notice
	var errs []error
	live := map[string]bool{}
	for _, p := range transcripts(w.Profiles) {
		st, err := os.Stat(p)
		if err != nil || now.Sub(st.ModTime()) > r.Within {
			continue // quiet for the whole window: nothing in it can count
		}
		live[p] = true
		f := w.files[p]
		if f == nil || st.Size() < f.offset {
			f = &file{}
			w.files[p] = f
		}
		if err := f.read(p); err != nil {
			errs = append(errs, err)
			continue
		}
		f.at = slices.DeleteFunc(f.at, func(t time.Time) bool { return now.Sub(t) > 2*r.Within })
		n, span := loop(f.at, r)
		n0 := notice(p)
		if _, done := w.seen[n0.Session]; n == 0 || done || now.Sub(f.at[len(f.at)-1]) > r.Within {
			continue
		}
		n0.Summaries, n0.Span = n, span
		if n0.Cwd, n0.Outputs, err = outputs(p, now.Add(-r.Within)); err != nil {
			errs = append(errs, err)
		}
		w.seen[n0.Session] = now
		out = append(out, n0)
	}
	for p := range w.files {
		if !live[p] {
			delete(w.files, p)
		}
	}
	if len(out) > 0 {
		errs = append(errs, w.save(now))
	}
	return out, errors.Join(errs...)
}

// loop is the most summaries within one window and the time they span, 0 when below the rule.
func loop(at []time.Time, r Rule) (n int, span time.Duration) {
	for i, j := 0, 0; j < len(at); j++ {
		for at[j].Sub(at[i]) > r.Within {
			i++
		}
		if c := j - i + 1; c >= r.Summaries && c >= n {
			n, span = c, at[j].Sub(at[i])
		}
	}
	return n, span
}

// transcripts lists every session and subagent transcript of every profile.
func transcripts(profiles string) []string {
	base := filepath.Join(profiles, "*", "claude-home", ".claude", "projects", "*")
	main, _ := filepath.Glob(filepath.Join(base, "*.jsonl"))
	subs, _ := filepath.Glob(filepath.Join(base, "*", "subagents", "*.jsonl"))
	return append(main, subs...)
}

// notice fills what the path says: the session and its account.
func notice(path string) Notice {
	dir, name := filepath.Split(path)
	n := Notice{Session: strings.TrimSuffix(name, ".jsonl")}
	if filepath.Base(dir) == "subagents" {
		n.Subagent = true
		n.Session = filepath.Base(filepath.Dir(filepath.Clean(dir)))
	}
	if head, _, ok := strings.Cut(path, "/claude-home/"); ok {
		n.Account = filepath.Base(head)
	}
	return n
}

// read takes the whole lines added since the last pass and keeps their summaries.
func (f *file) read(path string) error {
	fh, err := os.Open(path)
	if err != nil {
		return err
	}
	defer fh.Close()
	if _, err := fh.Seek(f.offset, io.SeekStart); err != nil {
		return err
	}
	return lines(fh, func(b []byte) {
		f.offset += int64(len(b))
		if !bytes.Contains(b, []byte("compact_boundary")) {
			return
		}
		var l struct{ Type, Subtype, Timestamp string }
		if json.Unmarshal(b, &l) != nil || l.Type != "system" || l.Subtype != "compact_boundary" {
			return
		}
		if t, err := time.Parse(time.RFC3339, l.Timestamp); err == nil {
			f.at = append(f.at, t)
		}
	})
}

// lines streams the complete lines of r; a last line without its newline is still being written.
func lines(r io.Reader, each func([]byte)) error {
	br := bufio.NewReaderSize(r, 1<<16)
	for {
		b, err := br.ReadBytes('\n')
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		each(b)
	}
}

type block struct {
	Type      string          `json:"type"`
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	Text      string          `json:"text"`
	ToolUseID string          `json:"tool_use_id"`
	Content   json.RawMessage `json:"content"`
	Input     struct {
		Command string `json:"command"`
	} `json:"input"`
}

// outputs reads a transcript once for its last cwd and the largest tool outputs since a time.
func outputs(path string, since time.Time) (cwd string, top []Output, err error) {
	fh, err := os.Open(path)
	if err != nil {
		return "", nil, err
	}
	defer fh.Close()
	kinds, sum := map[string]string{}, map[string]int{}
	err = lines(fh, func(b []byte) {
		if !bytes.Contains(b, []byte(`tool_use`)) && cwd != "" {
			return
		}
		var l struct {
			Cwd       string    `json:"cwd"`
			Timestamp time.Time `json:"timestamp"`
			Message   struct {
				Content json.RawMessage `json:"content"`
			} `json:"message"`
		}
		if json.Unmarshal(b, &l) != nil {
			return
		}
		if l.Cwd != "" {
			cwd = l.Cwd
		}
		for _, raw := range blocks(l.Message.Content) {
			var c block
			if json.Unmarshal(raw, &c) != nil {
				continue // an input of another shape: its result has no kind and is skipped
			}
			switch c.Type {
			case "tool_use":
				kinds[c.ID] = outputKind(c.Name, c.Input.Command)
			case "tool_result":
				if k := kinds[c.ToolUseID]; k != "" && !l.Timestamp.Before(since) {
					sum[k] += textLen(c.Content) / 4
				}
			}
		}
	})
	for k, n := range sum {
		if n > 0 {
			top = append(top, Output{k, n})
		}
	}
	slices.SortFunc(top, func(a, b Output) int {
		if a.Tokens != b.Tokens {
			return b.Tokens - a.Tokens
		}
		return strings.Compare(a.Kind, b.Kind)
	})
	return cwd, top[:min(topOutputs, len(top))], err
}

// blocks is a content list, nil for plain text.
func blocks(raw json.RawMessage) (out []json.RawMessage) {
	_ = json.Unmarshal(raw, &out)
	return out
}

// textLen is the characters of a tool result: plain text, or the text blocks of a list.
func textLen(raw json.RawMessage) (n int) {
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return len([]rune(s))
	}
	for _, b := range blocks(raw) {
		var c struct{ Type, Text string }
		if json.Unmarshal(b, &c) == nil && c.Type == "text" {
			n += len([]rune(c.Text))
		}
	}
	return n
}

var (
	fileDump   = regexp.MustCompile(`\b(cat|sed -n|head|tail)\b`)
	fileSearch = regexp.MustCompile(`\b(grep|find|rg)\b`)
)

// outputKind names a tool output like bin/crow-cost-audit does, so the notice and the report agree.
func outputKind(tool, cmd string) string {
	switch {
	case tool != "Bash":
		return tool
	case fileDump.MatchString(cmd) && !strings.Contains(cmd, "<<"):
		return "Bash:cat/sed/head"
	case fileSearch.MatchString(cmd):
		return "Bash:grep/find"
	case strings.Contains(cmd, "git "):
		return "Bash:git"
	case strings.Contains(cmd, "crow"):
		return "Bash:crow"
	}
	return "Bash:other"
}

func (w *Watch) load() error {
	if w.seen != nil {
		return nil
	}
	seen := map[string]time.Time{}
	b, err := os.ReadFile(filepath.Join(w.StateDir, StateName))
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if err == nil {
		if err := json.Unmarshal(b, &seen); err != nil {
			return fmt.Errorf("%s: %w", StateName, err)
		}
	}
	w.seen = seen
	return nil
}

func (w *Watch) save(now time.Time) error {
	for id, at := range w.seen {
		if now.Sub(at) > keepSeen {
			delete(w.seen, id)
		}
	}
	b, err := json.MarshalIndent(w.seen, "", " ")
	if err != nil {
		return err
	}
	p := filepath.Join(w.StateDir, StateName)
	if err := os.WriteFile(p+".tmp", b, 0o600); err != nil {
		return err
	}
	return os.Rename(p+".tmp", p)
}
