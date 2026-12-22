package butler

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// gated is a fake claude held turn by turn. Turn n streams "Draft n" and answers "Reply n"
// once release(n) ran. Account a1 hits a usage limit on turn cut.
type gated struct {
	t        *testing.T
	m        *Manager
	dir      string
	clock    atomic.Int64 // seconds past 15:18:00
	accounts []string
}

func newGated(t *testing.T, cut int) *gated {
	t.Helper()
	g := &gated{t: t, dir: t.TempDir()}
	script := filepath.Join(g.dir, "claude.sh")
	body := `#!/bin/sh
cd "$2"
echo '{"type":"system","subtype":"init","session_id":"S-'"$1"'","tools":[]}'
while IFS= read -r line; do
  case "$line" in *control_request*) continue;; esac
  printf '%s\n' "$line" >> in.log
  n=$(wc -l < in.log | tr -d ' ')
  echo '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Draft '"$n"'"}}}'
  while [ ! -e "go-$n" ]; do sleep 0.01; done
  if [ "$1" = a1 ] && [ "$n" = "$3" ]; then
    echo '{"type":"result","subtype":"success","is_error":true,"result":"Claude AI usage limit reached","session_id":"S"}'
    continue
  fi
  echo '{"type":"assistant","message":{"content":[{"type":"text","text":"Reply '"$n"'"}]}}'
  echo '{"type":"result","subtype":"success","session_id":"S-'"$1"'"}'
done
`
	if err := os.WriteFile(script, []byte(body), 0o755); err != nil {
		t.Fatal(err)
	}
	base := time.Date(2026, 12, 22, 15, 18, 0, 0, time.Local)
	g.m = New(Options{Dir: t.TempDir(),
		Now:      func() time.Time { return base.Add(time.Duration(g.clock.Load()) * time.Second) },
		Pick:     func() (string, error) { return "a1", nil },
		PickSkip: func([]string) (string, error) { return "a2", nil },
		Launch: func(account, _ string) (*exec.Cmd, error) {
			g.accounts = append(g.accounts, account)
			return exec.Command(script, account, g.dir, fmt.Sprint(cut)), nil
		}})
	t.Cleanup(g.m.Close)
	return g
}

func (g *gated) say(at int64, text string) {
	g.t.Helper()
	g.clock.Store(at)
	if _, err := g.m.Say("main", text, "nest", ""); err != nil {
		g.t.Fatal(err)
	}
}

// release lets turn n end at the given second.
func (g *gated) release(at int64, n int) {
	g.t.Helper()
	g.clock.Store(at)
	if err := os.WriteFile(filepath.Join(g.dir, fmt.Sprintf("go-%d", n)), nil, 0o600); err != nil {
		g.t.Fatal(err)
	}
}

// drafting waits until turn n streams its reply.
func (g *gated) drafting(n int) {
	g.t.Helper()
	wait(g.t, g.m, "main", func(v View) bool { return v.Partial == fmt.Sprintf("Draft %d", n) })
}

func (g *gated) idle(replies int) View {
	g.t.Helper()
	return wait(g.t, g.m, "main", func(v View) bool { return !v.Busy && len(crow(v)) == replies })
}

// received lists the text of each turn the model got.
func (g *gated) received() []string {
	g.t.Helper()
	b, err := os.ReadFile(filepath.Join(g.dir, "in.log"))
	if err != nil {
		g.t.Fatal(err)
	}
	var out []string
	for _, l := range strings.Split(strings.TrimSpace(string(b)), "\n") {
		var in struct{ Message struct{ Content string } }
		if err := json.Unmarshal([]byte(l), &in); err != nil {
			g.t.Fatal(err)
		}
		out = append(out, in.Message.Content)
	}
	return out
}

// item_508 AC1, AC2, AC3, AC5: each queued message carries its own line, in order; a message
// sent while the butler is free carries none; the transcript keeps the owner's words only.
func TestQueuedMessagesSayWhenTheyWereSent(t *testing.T) {
	g := newGated(t, 0)
	g.release(0, 1)
	g.say(0, "one")
	g.idle(1)
	g.say(10, "two")
	g.drafting(2)
	g.say(20, "three")
	g.say(25, "four")
	g.release(29, 2)
	g.drafting(3)
	g.release(40, 3)
	g.release(40, 4)
	v := g.idle(4)

	want := []string{
		"[nest] one",
		"[nest] two",
		`[nest] (sent 15:18:20, while you were working. Last finished reply by then: "Reply 1". Still being written then: "Draft 2".)` + "\n" + stillOpen + "three",
		`[nest] (sent 15:18:25, while you were working. Last finished reply by then: "Reply 1". Still being written then: "Draft 2".)` + "\n" + stillOpen + "four",
	}
	got := g.received()
	if len(got) != len(want) {
		t.Fatalf("turns %q", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("turn %d:\n got %q\nwant %q", i+1, got[i], want[i])
		}
	}
	var you []string
	for _, x := range v.Messages {
		if x.Role == "you" {
			you = append(you, x.Text)
		}
	}
	if strings.Join(you, "|") != "one|two|three|four" {
		t.Fatalf("transcript %q", you)
	}
}

// item_508 AC4: a queued turn cut by a usage limit keeps its line on the next account.
func TestQueuedMessageKeepsItsLineOnTheNextAccount(t *testing.T) {
	g := newGated(t, 2)
	g.say(0, "one")
	g.drafting(1)
	g.say(5, "two")
	g.release(9, 1)
	g.drafting(2)
	g.release(12, 2)
	g.release(12, 3)
	g.idle(2)
	got := g.received()
	if len(got) != 3 || strings.Join(g.accounts, ",") != "a1,a2" {
		t.Fatalf("turns %q on %v", got, g.accounts)
	}
	for i, when := range map[int]string{1: "while you were working", 2: "before your last reply finished; delivered 15:18:12"} {
		want := `[nest] (sent 15:18:05, ` + when + `. No finished reply by then. Still being written then: "Draft 1".)` + "\n"
		if i == 1 { // it joined the running turn (item_544)
			want += stillOpen
		}
		want += "two"
		if !strings.HasSuffix(got[i], want) {
			t.Errorf("turn %d:\n got %q\nwant suffix %q", i+1, got[i], want)
		}
	}
}

// Core turns queued behind a running one carry no line.
func TestQueuedCoreTurnHasNoLine(t *testing.T) {
	g := newGated(t, 0)
	g.say(0, "one")
	g.drafting(1)
	if _, err := g.m.Say("main", "run 1 failed", "core", "notice"); err != nil {
		t.Fatal(err)
	}
	g.release(1, 1)
	g.release(1, 2)
	g.idle(2)
	if got := g.received(); got[1] != "[core · notice] run 1 failed" {
		t.Fatalf("core turn %q", got[1])
	}
}
