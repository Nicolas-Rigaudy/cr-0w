package butler

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// TestContextCapWrapsAndStartsFresh drives a fake stream whose first reply reports 130k
// context: core queues the wrap turn ahead of the owner's next message, ends the session
// after it, and the owner's message opens a fresh session that reads the open threads.
func TestContextCapWrapsAndStartsFresh(t *testing.T) {
	dir := t.TempDir()
	log := filepath.Join(dir, "in.log")
	script := filepath.Join(dir, "claude.sh")
	body := `#!/bin/sh
echo '{"type":"system","subtype":"init","session_id":"S-'"$2"'","tools":[]}'
while IFS= read -r line; do
  printf '%s\n' "$line" >> "` + log + `"
  n=4000
  case "$line" in *'content":"[nest] big'*) n=130000; sleep 0.3;; esac
  echo "{\"type\":\"assistant\",\"message\":{\"usage\":{\"input_tokens\":12,\"cache_read_input_tokens\":$n,\"cache_creation_input_tokens\":300},\"content\":[{\"type\":\"text\",\"text\":\"ok\"}]}}"
  echo '{"type":"result","subtype":"success","session_id":"S-'"$2"'"}'
done
`
	if err := os.WriteFile(script, []byte(body), 0o755); err != nil {
		t.Fatal(err)
	}
	var calls []launch
	gen := 0
	m := New(Options{Dir: t.TempDir(), Pick: func() (string, error) { return "auto1", nil },
		Threads: "/vault/crow/Open Threads.md",
		Launch: func(account, resume string) (*exec.Cmd, error) {
			calls = append(calls, launch{account, resume})
			gen++
			return exec.Command(script, account, string(rune('0'+gen))), nil
		}})
	defer m.Close()
	if _, err := m.Say("main", "big question", "nest", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Say("main", "next one", "nest", ""); err != nil { // queued behind the big turn
		t.Fatal(err)
	}
	v := wait(t, m, "main", func(v View) bool { return len(crow(v)) == 3 && !v.Busy })

	b, _ := os.ReadFile(log)
	lines := strings.Split(strings.TrimSpace(string(b)), "\n")
	if len(lines) != 3 {
		t.Fatalf("want 3 turns sent, got %d:\n%s", len(lines), b)
	}
	if !strings.Contains(lines[1], "past the 120k cap") || !strings.Contains(lines[1], "/vault/crow/Open Threads.md") {
		t.Fatalf("turn 2 must be the wrap: %s", lines[1])
	}
	if !strings.Contains(lines[2], "fresh session") || !strings.Contains(lines[2], "Read `/vault/crow/Open Threads.md`") ||
		!strings.Contains(lines[2], "next one") || !strings.Contains(lines[2], "[earlier in this conversation") {
		t.Fatalf("turn 3 must open the fresh session on the threads: %s", lines[2])
	}
	if len(calls) != 2 || calls[1].resume != "" {
		t.Fatalf("the owner's turn after the wrap runs on a new session: %+v", calls)
	}
	var roles []string
	for _, x := range v.Messages {
		roles = append(roles, x.Role)
	}
	got := strings.Join(roles, ",")
	if got != "you,you,crow,note,crow,fresh,crow" {
		t.Fatalf("transcript roles %s", got)
	}
	meta, _ := m.Meta("main")
	if meta.Ctx >= 20_000 || meta.SessionID != "S-2" || v.Ctx != meta.Ctx {
		t.Fatalf("fresh session under 20k: meta %+v view ctx %d", meta, v.Ctx)
	}
}
