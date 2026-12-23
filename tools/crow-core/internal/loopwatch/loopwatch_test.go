package loopwatch

import (
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

var start = time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC)

type fixture struct {
	t    *testing.T
	w    *Watch
	path string
	now  time.Time
}

func setup(t *testing.T) *fixture {
	t.Helper()
	profiles, state := t.TempDir(), t.TempDir()
	f := &fixture{t: t, now: start}
	f.path = filepath.Join(profiles, "main", "claude-home", ".claude", "projects", "-w-app", "0a1b2c3d-session.jsonl")
	f.w = &Watch{Profiles: profiles, StateDir: state, Now: func() time.Time { return f.now }}
	return f
}

// add appends raw text to the transcript at path, dated now.
func (f *fixture) add(path, text string) {
	f.t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		f.t.Fatal(err)
	}
	fh, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		f.t.Fatal(err)
	}
	defer fh.Close()
	if _, err := fh.WriteString(text); err != nil {
		f.t.Fatal(err)
	}
	if err := os.Chtimes(path, f.now, f.now); err != nil {
		f.t.Fatal(err)
	}
}

func (f *fixture) at(min int) *fixture {
	f.now = start.Add(time.Duration(min) * time.Minute)
	return f
}

func (f *fixture) summary() {
	f.add(f.path, fmt.Sprintf(`{"type":"system","subtype":"compact_boundary","timestamp":%q}`+"\n", f.now.Format(time.RFC3339Nano)))
}

func (f *fixture) output(id, tool, input string, chars int) {
	ts := f.now.Format(time.RFC3339Nano)
	f.add(f.path, fmt.Sprintf(`{"type":"assistant","cwd":"/w/app.wt/fix-1","timestamp":%q,"message":{"content":[{"type":"tool_use","id":%q,"name":%q,"input":%s}]}}`+"\n", ts, id, tool, input))
	f.add(f.path, fmt.Sprintf(`{"type":"user","cwd":"/w/app.wt/fix-1","timestamp":%q,"message":{"content":[{"type":"tool_result","tool_use_id":%q,"content":%q}]}}`+"\n", ts, id, strings.Repeat("x", chars)))
}

func (f *fixture) pass() []Notice {
	f.t.Helper()
	n, err := f.w.Pass(DefaultRule)
	if err != nil {
		f.t.Fatal(err)
	}
	return n
}

// AC2: 3 summaries in 60 minutes raise one notice, a fourth raises none, a restart neither.
func TestThreeSummariesRaiseOneNotice(t *testing.T) {
	f := setup(t)
	f.at(0).summary()
	f.at(5).output("t1", "Bash", `{"command":"sed -n 1,900p work.go"}`, 48_000)
	f.output("t2", "Read", `{"file_path":"a.go"}`, 8_000)
	f.at(20).summary()
	if n := f.pass(); len(n) != 0 {
		t.Fatalf("2 summaries raised %v", n)
	}
	f.at(42).summary()
	n := f.pass()
	want := []Notice{{Session: "0a1b2c3d-session", Account: "main", Cwd: "/w/app.wt/fix-1", Summaries: 3, Span: 42 * time.Minute,
		Outputs: []Output{{"Bash:cat/sed/head", 12_000}, {"Read", 2_000}}}}
	if !reflect.DeepEqual(n, want) {
		t.Fatalf("notice = %+v, want %+v", n, want)
	}
	if got, want := n[0].Text(""), "app (fix-1), session 0a1b2c3d on main: 3 summaries in 42 minutes. "+
		"Largest outputs in tokens: Bash:cat/sed/head 12.0k, Read 2.0k."; got != want {
		t.Errorf("text = %q, want %q", got, want)
	}
	f.at(50).summary()
	if n := f.pass(); len(n) != 0 {
		t.Fatalf("the fourth summary raised %v", n)
	}
	f.w = &Watch{Profiles: f.w.Profiles, StateDir: f.w.StateDir, Now: f.w.Now} // core restarts
	f.at(55).summary()
	if n := f.pass(); len(n) != 0 {
		t.Fatalf("a restart raised %v again", n)
	}
}

// AC3: 2 summaries in the window raise none, also next to older ones or to text that names a boundary.
func TestTwoSummariesRaiseNone(t *testing.T) {
	f := setup(t)
	f.at(0).summary()
	f.pass()
	f.at(61).summary()
	f.at(90).summary()
	f.output("t1", "Bash", `{"command":"grep compact_boundary x"}`, 10)
	f.add(f.path, `{"type":"user","message":{"content":"\"subtype\":\"compact_boundary\""}}`+"\n")
	if n := f.pass(); len(n) != 0 {
		t.Fatalf("raised %v", n)
	}
}

// An old loop found after core was down is not news.
func TestOldLoopRaisesNone(t *testing.T) {
	f := setup(t)
	for _, m := range []int{0, 5, 10} {
		f.at(m).summary()
	}
	f.at(80).output("t1", "Read", `{}`, 10)
	if n := f.pass(); len(n) != 0 {
		t.Fatalf("raised %v", n)
	}
}

// A line still being written counts once it is whole; a subagent reports under its parent.
func TestPartialLineAndSubagent(t *testing.T) {
	f := setup(t)
	f.path = filepath.Join(strings.TrimSuffix(f.path, ".jsonl"), "subagents", "agent-1.jsonl")
	f.at(0).summary()
	f.at(1).summary()
	line := fmt.Sprintf(`{"type":"system","subtype":"compact_boundary","timestamp":%q}`, start.Add(2*time.Minute).Format(time.RFC3339))
	f.at(2).add(f.path, line[:40])
	if n := f.pass(); len(n) != 0 {
		t.Fatalf("half a line raised %v", n)
	}
	f.add(f.path, line[40:]+"\n")
	n := f.pass()
	if len(n) != 1 || n[0].Session != "0a1b2c3d-session" || !n[0].Subagent {
		t.Fatalf("notices = %+v", n)
	}
	if got := n[0].Text("app (night)"); !strings.HasPrefix(got, "app (night), a subagent of session 0a1b2c3d on main: 3 summaries in 2 minutes.") {
		t.Errorf("text = %q", got)
	}
}

func TestLoadRule(t *testing.T) {
	p := filepath.Join(t.TempDir(), "policy.yaml")
	if r, err := LoadRule(p); err != nil || r != DefaultRule {
		t.Fatalf("no file: %+v, %v", r, err)
	}
	for _, c := range []struct {
		text string
		want Rule
		bad  bool
	}{
		{"commits: {types: [new]}\n", DefaultRule, false},
		{"loop_notice: {summaries: 5}\n", Rule{Summaries: 5, Within: time.Hour}, false},
		{"loop_notice: {summaries: 4, within: 30m, off: true}\n", Rule{Off: true, Summaries: 4, Within: 30 * time.Minute}, false},
		{"loop_notice: {summaries: 1}\n", DefaultRule, true},
		{"loop_notice: {within: soon}\n", DefaultRule, true},
	} {
		if err := os.WriteFile(p, []byte(c.text), 0o600); err != nil {
			t.Fatal(err)
		}
		if r, err := LoadRule(p); r != c.want || (err != nil) != c.bad {
			t.Errorf("%q: %+v, %v", c.text, r, err)
		}
	}
	f := setup(t)
	for _, m := range []int{0, 1, 2} {
		f.at(m).summary()
	}
	if n, err := f.w.Pass(Rule{Off: true, Summaries: 3, Within: time.Hour}); err != nil || n != nil {
		t.Errorf("off: %v, %v", n, err)
	}
}
