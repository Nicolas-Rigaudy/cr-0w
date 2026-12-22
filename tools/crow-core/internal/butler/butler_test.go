package butler

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// fake writes a script that acts as claude: an init event on start, then for each input
// line a tool call, a tool result, the echoed text and a result event.
func fake(t *testing.T, tools string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "claude.sh")
	script := `#!/bin/sh
echo '{"type":"system","subtype":"init","session_id":"S-'"$1"'","tools":` + tools + `}'
while IFS= read -r line; do
  case "$line" in *control_request*) continue;; esac
  text=$(printf '%s' "$line" | sed 's/.*"content":"\([^"]*\)".*/\1/')
  case "$text" in *slow*) sleep 0.3;; esac
  echo '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Sir"}}}'
  echo '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t1","name":"mcp__core__mission_new","input":{"kind":"review","project":"api"}}]}}'
  echo '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","content":"{\"mission_id\":\"20261118-review-api-412\",\"inbox\":true}"}]}}'
  printf '%s\n' "{\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"text\",\"text\":\"re: $1 $text\"}]}}"
  echo '{"type":"result","subtype":"success","session_id":"S-'"$1"'"}'
done
`
	if err := os.WriteFile(p, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return p
}

type launch struct{ account, resume string }

func manager(t *testing.T, script string, calls *[]launch) *Manager {
	t.Helper()
	dir := t.TempDir()
	return New(Options{Dir: dir, Pick: func() (string, error) { return "auto1", nil },
		Launch: func(account, resume string) (*exec.Cmd, error) {
			*calls = append(*calls, launch{account, resume})
			return exec.Command(script, account), nil
		}})
}

func wait(t *testing.T, m *Manager, conv string, ok func(View) bool) View {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for {
		v, err := m.Get(conv, 0)
		if err != nil {
			t.Fatal(err)
		}
		if ok(v) {
			return v
		}
		if time.Now().After(deadline) {
			t.Fatalf("timeout; view %+v", v)
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func crow(v View) []Msg {
	var out []Msg
	for _, m := range v.Messages {
		if m.Role == "crow" {
			out = append(out, m)
		}
	}
	return out
}

func TestAutoPickFailureEndsTheTurnWithANote(t *testing.T) {
	var calls []launch
	m := manager(t, fake(t, `[]`), &calls)
	m.o.Pick = func() (string, error) {
		return "", errors.New("no account can run the butler: crow: no allowed account runs claude (cx: runs codex).")
	}
	msg, err := m.Say("main", "hello", "nest", "")
	if err == nil || msg.Seq == 0 {
		t.Fatalf("want the message kept and an error, got %+v %v", msg, err)
	}
	v, _ := m.Get("main", 0)
	last := v.Messages[len(v.Messages)-1]
	if v.Busy || v.Running || len(calls) != 0 {
		t.Fatalf("turn must end with no process: busy %v running %v launches %v", v.Busy, v.Running, calls)
	}
	if last.Role != "note" || !strings.Contains(last.Text, "no account can run the butler") || !strings.Contains(last.Text, "cx: runs codex") {
		t.Fatalf("note %+v", last)
	}
}

func TestTurnQueueAndChips(t *testing.T) {
	var calls []launch
	m := manager(t, fake(t, `["mcp__core__brief"]`), &calls)
	defer m.Close()
	if _, err := m.Say("main", "slow one", "nest", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Say("main", "two", "phone", "mrs, picked: MR !251"); err != nil { // mid-turn: queued, with the view
		t.Fatal(err)
	}
	v := wait(t, m, "main", func(v View) bool { return len(crow(v)) == 2 && !v.Busy })
	c := crow(v)
	if !strings.Contains(c[0].Text, "[nest] slow one") || !strings.Contains(c[1].Text, "[phone · mrs, picked: MR !251] (sent ") {
		t.Fatalf("replies %+v", c)
	}
	if len(c[1].Chips) != 2 || c[1].Chips[0].Href != "/missions/20261118-review-api-412" || c[1].Chips[1].Href != "/inbox" {
		t.Fatalf("chips %+v", c[1].Chips)
	}
	if len(calls) != 1 || calls[0] != (launch{"auto1", ""}) {
		t.Fatalf("launches %+v", calls)
	}
	meta, _ := m.Meta("main")
	if meta.SessionID != "S-auto1" || meta.Account != "auto1" {
		t.Fatalf("meta %+v", meta)
	}
	for _, x := range v.Messages {
		if x.Role == "you" && strings.Contains(x.Text, "picked") {
			t.Fatalf("the view stays out of the transcript: %+v", x)
		}
	}
	if v.Messages[1].Role != "you" || v.Messages[2].Role != "tool" || v.Messages[2].Text != "mission_new · review · api" {
		t.Fatalf("messages %+v", v.Messages)
	}
}

func TestResumeAfterIdleAndReload(t *testing.T) {
	var calls []launch
	script := fake(t, `["mcp__core__brief"]`)
	m := manager(t, script, &calls)
	m.o.Idle = 50 * time.Millisecond
	m.Say("main", "hello", "", "")
	wait(t, m, "main", func(v View) bool { return len(crow(v)) == 1 && !v.Running })
	m.Say("main", "again", "", "")
	wait(t, m, "main", func(v View) bool { return len(crow(v)) == 2 })
	if len(calls) != 2 || calls[1] != (launch{"auto1", "S-auto1"}) {
		t.Fatalf("launches %+v", calls)
	}
	m.Close()
	// A new manager on the same dir reads the transcript back (AC4).
	m2 := New(Options{Dir: m.o.Dir})
	v, _ := m2.Get("main", 2)
	if v.Last != len(v.Messages)+2 || v.Messages[0].Seq != 3 {
		t.Fatalf("reload %+v", v)
	}
}

func TestAccountChangeSeedsFreshSession(t *testing.T) {
	var calls []launch
	m := manager(t, fake(t, `["mcp__core__brief"]`), &calls)
	defer m.Close()
	m.Say("main", "first", "", "")
	wait(t, m, "main", func(v View) bool { return len(crow(v)) == 1 && !v.Busy })
	if err := m.SetAccount("main", "spare2"); err != nil {
		t.Fatal(err)
	}
	m.Say("main", "second", "", "")
	v := wait(t, m, "main", func(v View) bool { return len(crow(v)) == 2 && !v.Busy })
	if len(calls) != 2 || calls[1] != (launch{"spare2", ""}) {
		t.Fatalf("launches %+v", calls)
	}
	last := crow(v)[1].Text
	if !strings.HasPrefix(last, "re: spare2 [earlier in this conversation") || !strings.Contains(last, "owner: first") {
		t.Fatalf("seed %q", last)
	}
	if v.Account != "spare2" || crow(v)[1].Account != "spare2" {
		t.Fatalf("account %+v", v)
	}
}

func TestLoosePermissionModeStopsProcess(t *testing.T) {
	var calls []launch
	m := manager(t, fake(t, `["mcp__core__brief","Bash"],"permissionMode":"bypassPermissions"`), &calls)
	defer m.Close()
	m.Say("main", "hi", "", "")
	v := wait(t, m, "main", func(v View) bool { return !v.Busy && !v.Running && len(v.Messages) >= 2 })
	if len(crow(v)) != 0 || !strings.Contains(v.Messages[1].Text, "permission mode bypassPermissions") {
		t.Fatalf("view %+v", v)
	}
}

func TestBadInput(t *testing.T) {
	m := New(Options{Dir: t.TempDir()})
	if _, err := m.Get("../x", 0); err != ErrConv {
		t.Fatalf("conv: %v", err)
	}
	if _, err := m.Say("main", "  ", "", ""); err == nil {
		t.Fatal("empty text accepted")
	}
	if _, err := m.Say("main", "hi", "", ""); err == nil || !strings.Contains(err.Error(), "disabled") {
		t.Fatalf("no launcher: %v", err)
	}
	v, _ := m.Get("main", 0)
	if len(v.Messages) != 2 || v.Messages[1].Role != "note" {
		t.Fatalf("note %+v", v)
	}
}

func TestClearStartsFreshAndHidesHistory(t *testing.T) {
	var calls []launch
	m := manager(t, fake(t, `["mcp__core__brief"]`), &calls)
	defer m.Close()
	m.Say("main", "first", "", "")
	wait(t, m, "main", func(v View) bool { return len(crow(v)) == 1 && !v.Busy })
	v, err := m.Clear("main")
	if err != nil {
		t.Fatal(err)
	}
	if len(v.Messages) != 0 || v.Cleared == 0 || v.Cleared != v.Last || v.Running {
		t.Fatalf("after clear %+v", v)
	}
	m.Say("main", "second", "", "")
	v = wait(t, m, "main", func(v View) bool { return len(crow(v)) == 1 && !v.Busy })
	if len(calls) != 2 || calls[1].resume != "" {
		t.Fatalf("launches %+v", calls)
	}
	if got := crow(v)[0].Text; got != "re: auto1 second" {
		t.Fatalf("fresh turn carried history: %q", got)
	}
	if v.Messages[0].Seq <= v.Cleared {
		t.Fatalf("view shows cleared messages %+v", v)
	}
	// An account change after a clear seeds nothing from before it.
	m.SetAccount("main", "spare2")
	m.Say("main", "third", "", "")
	v = wait(t, m, "main", func(v View) bool { return len(crow(v)) == 2 && !v.Busy })
	if last := crow(v)[1].Text; strings.Contains(last, "first") {
		t.Fatalf("seed reached past the clear: %q", last)
	}
	if _, err := m.Clear("BAD id"); !errors.Is(err, ErrConv) {
		t.Fatalf("bad id %v", err)
	}
}

// A login failure is one note naming the account and the sign-in command, not a crow reply;
// the process stops so the next turn starts on the new login.
func TestLoginFailureIsOneNoteWithTheCommand(t *testing.T) {
	p := filepath.Join(t.TempDir(), "claude.sh")
	script := `#!/bin/sh
echo '{"type":"system","subtype":"init","session_id":"S1","tools":[]}'
while IFS= read -r line; do
  case "$line" in *control_request*) continue;; esac
  echo '{"type":"assistant","message":{"model":"<synthetic>","content":[{"type":"text","text":"Failed to authenticate: expired"}]},"error":"authentication_failed"}'
  echo '{"type":"result","subtype":"success","is_error":true,"result":"Failed to authenticate: expired","session_id":"S1"}'
done
`
	if err := os.WriteFile(p, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	var calls []launch
	m := New(Options{Dir: t.TempDir(), Pick: func() (string, error) { return "acct", nil },
		LoginHint: func(a string) string { return "login " + a },
		Launch: func(account, resume string) (*exec.Cmd, error) {
			calls = append(calls, launch{account, resume})
			return exec.Command(p), nil
		}})
	defer m.Close()
	m.Say("main", "hi", "", "")
	m.Say("main", "again", "", "")
	v := wait(t, m, "main", func(v View) bool { return !v.Busy && !v.Running && len(v.Messages) >= 3 })
	if len(crow(v)) != 0 || len(v.Messages) != 3 || v.Messages[2].Role != "note" ||
		!strings.Contains(v.Messages[2].Text, "account acct") || !strings.Contains(v.Messages[2].Text, "`login acct`") {
		t.Fatalf("view %+v", v)
	}
	m.Say("main", "after login", "", "")
	wait(t, m, "main", func(v View) bool { return !v.Busy && len(v.Messages) >= 5 })
	if len(calls) != 2 {
		t.Fatalf("want a fresh launch after the failure, got %+v", calls)
	}
}

// item_415 AC3: work the butler starts is not watched; the supervisor owns run notices.
func TestStartedWorkIsNotWatched(t *testing.T) {
	var calls []launch
	m := manager(t, fake(t, `[]`), &calls)
	defer m.Close()
	if _, err := m.Say("main", "review the api", "nest", ""); err != nil {
		t.Fatal(err)
	}
	wait(t, m, "main", func(v View) bool { return len(crow(v)) == 1 && !v.Busy })
	b, err := os.ReadFile(filepath.Join(m.o.Dir, "main", "meta.json"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(b), "watch") {
		t.Fatalf("meta keeps a watch: %s", b)
	}
}

// item_415 AC2: a supervisor ask is announced once, as one "ask" message, and the model
// gets no turn for it.
func TestAnnounceOnce(t *testing.T) {
	var calls []launch
	m := manager(t, fake(t, `[]`), &calls)
	defer m.Close()
	small := InboxAsk{ID: "a1", Child: "h-1", Question: "Rebase or merge?", Options: []string{"Rebase", "Merge"}, Recommend: 1}
	big := InboxAsk{ID: "a2", Child: "h-2", Question: "Pick a board", Big: true}
	if n, err := m.Announce("main", []InboxAsk{small, big}); err != nil || n != 2 {
		t.Fatalf("first pass: %d %v", n, err)
	}
	if n, _ := m.Announce("main", []InboxAsk{small, big}); n != 0 {
		t.Fatalf("announced again: %d", n)
	}
	v, _ := m.Get("main", 0)
	if len(v.Messages) != 2 || v.Busy || len(calls) != 0 {
		t.Fatalf("view %+v, calls %+v", v, calls)
	}
	a := v.Messages[0]
	if a.Role != "ask" || a.Ask == nil || a.Ask.ID != "a1" || a.Text != "h-1: Rebase or merge?" || len(a.Chips) != 0 {
		t.Fatalf("small ask %+v", a)
	}
	if b := v.Messages[1]; b.Ask == nil || !b.Ask.Big || len(b.Chips) != 1 || b.Chips[0].Href != "/inbox" {
		t.Fatalf("big ask %+v", b)
	}
	// a fresh manager over the same dir keeps the announced ids
	m2 := New(m.o)
	if n, _ := m2.Announce("main", []InboxAsk{small}); n != 0 {
		t.Fatalf("announced again after a restart: %d", n)
	}
}

// The butler runs in the normal session's mode and tells its guard whose turn runs (item_421).
func TestOwnerModeWritesTheTurnFile(t *testing.T) {
	script := fake(t, `["mcp__core__brief","Bash"],"permissionMode":"bypassPermissions"`)
	dir := t.TempDir()
	var env []string
	m := New(Options{Dir: dir, Mode: OwnerMode, Pick: func() (string, error) { return "auto1", nil },
		Launch: func(account, resume string) (*exec.Cmd, error) {
			cmd := exec.Command(script, account)
			cmd.Env = []string{"PATH=" + os.Getenv("PATH")}
			return cmd, nil
		}})
	defer m.Close()
	turnFile := filepath.Join(dir, "main", "turn")
	for _, tc := range []struct{ text, surface, want string }{
		{"retry the failed job", "nest", "owner"},
		{"run 1 failed", "core", "other"},
	} {
		if _, err := m.Say("main", tc.text, tc.surface, ""); err != nil {
			t.Fatal(err)
		}
		v := wait(t, m, "main", func(v View) bool { return !v.Busy && len(crow(v)) > 0 && strings.Contains(crow(v)[len(crow(v))-1].Text, tc.text) })
		if got, _ := os.ReadFile(turnFile); string(got) != tc.want {
			t.Fatalf("%s turn: file %q, want %q (view %+v)", tc.surface, got, tc.want, v)
		}
	}
	c, _ := m.get("main")
	c.mu.Lock()
	if c.proc != nil {
		env = c.proc.cmd.Env
	}
	c.mu.Unlock()
	if !slices.Contains(env, TurnEnv+"="+turnFile) {
		t.Fatalf("env misses %s: %v", TurnEnv, env)
	}
}

// item_436: a child report is one note line in Butler's thread, with no model turn.
func TestNotePostsOneLineWithoutTurn(t *testing.T) {
	var calls []launch
	m := manager(t, fake(t, `[]`), &calls)
	defer m.Close()
	if err := m.Note("main", "demo reported: done"); err != nil {
		t.Fatal(err)
	}
	v, _ := m.Get("main", 0)
	if len(v.Messages) != 1 || v.Messages[0].Role != "note" || v.Messages[0].Text != "demo reported: done" || len(calls) != 0 {
		t.Fatalf("view %+v, calls %+v", v, calls)
	}
}
