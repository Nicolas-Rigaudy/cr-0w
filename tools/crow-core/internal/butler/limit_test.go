package butler

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// TestUsageLimitMovesToNextAccount: a turn cut by a usage limit on an auto account runs again
// on the account PickSkip returns, seeded from the transcript; the cut account is skipped.
func TestUsageLimitMovesToNextAccount(t *testing.T) {
	dir := t.TempDir()
	log := filepath.Join(dir, "in.log")
	script := filepath.Join(dir, "claude.sh")
	body := `#!/bin/sh
echo '{"type":"system","subtype":"init","session_id":"S-'"$1"'","tools":[]}'
while IFS= read -r line; do
  case "$line" in *control_request*) continue;; esac
  printf '%s %s\n' "$1" "$line" >> "` + log + `"
  if [ "$1" = "a1" ]; then
    echo '{"type":"assistant","error":"rate_limit","message":{"model":"<synthetic>","content":[{"type":"text","text":"limit"}]}}'
    echo '{"type":"result","subtype":"success","is_error":true,"result":"Claude AI usage limit reached|1765400000","session_id":"S-a1"}'
  else
    echo '{"type":"assistant","message":{"content":[{"type":"text","text":"done"}]}}'
    echo '{"type":"result","subtype":"success","session_id":"S-'"$1"'"}'
  fi
done
`
	if err := os.WriteFile(script, []byte(body), 0o755); err != nil {
		t.Fatal(err)
	}
	var calls []launch
	var skips [][]string
	m := New(Options{Dir: t.TempDir(), Name: "supervisor",
		Pick: func() (string, error) { return "a1", nil },
		PickSkip: func(skip []string) (string, error) {
			skips = append(skips, skip)
			return "a2", nil
		},
		Launch: func(account, resume string) (*exec.Cmd, error) {
			calls = append(calls, launch{account, resume})
			return exec.Command(script, account), nil
		}})
	defer m.Close()
	if _, err := m.Say("sup", "check the runs", "core", ""); err != nil {
		t.Fatal(err)
	}
	v := wait(t, m, "sup", func(v View) bool { return len(crow(v)) == 1 && !v.Busy })
	if len(calls) != 2 || calls[0].account != "a1" || calls[1].account != "a2" || calls[1].resume != "" {
		t.Fatalf("want a1 then a fresh a2: %+v", calls)
	}
	if len(skips) != 1 || strings.Join(skips[0], ",") != "a1" {
		t.Fatalf("a1 must be skipped: %v", skips)
	}
	b, _ := os.ReadFile(log)
	lines := strings.Split(strings.TrimSpace(string(b)), "\n")
	if len(lines) != 2 || !strings.HasPrefix(lines[1], "a2 ") || !strings.Contains(lines[1], "check the runs") {
		t.Fatalf("the cut turn must run again on a2:\n%s", b)
	}
	var notes []string
	for _, x := range v.Messages {
		if x.Role == "note" {
			notes = append(notes, x.Text)
		}
	}
	if len(notes) != 1 || !strings.Contains(notes[0], "usage limit on account a1: moving") {
		t.Fatalf("notes %q", notes)
	}
	if st, _ := m.State("sup"); st.Account != "a2" || st.Busy {
		t.Fatalf("state %+v", st)
	}
	if down, _ := m.Stop("sup"); !down {
		t.Fatal("an idle conversation stops")
	}
}

func TestLimitText(t *testing.T) {
	for s, want := range map[string]bool{
		"Claude AI usage limit reached|1765400000": true,
		"You've hit your limit · resets 3pm":       true,
		"API Error: 500":                           false,
	} {
		if LimitText(s) != want {
			t.Errorf("%q: want %v", s, want)
		}
	}
}

// TestRestartKeepsAutoAccountUnpinned: after a restart an auto-picked account stays auto, so a
// limit still moves on; an account the owner set stays pinned.
func TestRestartKeepsAutoAccountUnpinned(t *testing.T) {
	dir := t.TempDir()
	conv := filepath.Join(dir, "sup")
	if err := os.MkdirAll(conv, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(conv, "meta.json"), []byte(`{"account":"a1"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	m := New(Options{Dir: dir, Name: "supervisor"})
	if v, err := m.Get("sup", 0); err != nil || v.Account != "" {
		t.Fatalf("a persisted live account is not a pin: %+v %v", v, err)
	}
	if err := m.SetAccount("sup", "a2"); err != nil {
		t.Fatal(err)
	}
	m.Close()
	m2 := New(Options{Dir: dir, Name: "supervisor"})
	defer m2.Close()
	if v, _ := m2.Get("sup", 0); v.Account != "a2" {
		t.Fatalf("an owner pin survives a restart: %+v", v)
	}
}

func TestLimitsListTheCutAccount(t *testing.T) {
	if r := LimitReset("Claude AI usage limit reached|1765400000"); r.Unix() != 1765400000 {
		t.Fatalf("reset %v", r)
	}
	if !LimitReset("You've hit your limit · resets 3pm").IsZero() {
		t.Fatal("no epoch: no reset")
	}
	dir := t.TempDir()
	script := filepath.Join(dir, "claude.sh")
	body := `#!/bin/sh
echo '{"type":"system","subtype":"init","session_id":"S","tools":[]}'
while IFS= read -r line; do
  case "$line" in *control_request*) continue;; esac
  echo '{"type":"result","subtype":"success","is_error":true,"result":"Claude AI usage limit reached|4102444800","session_id":"S"}'
done
`
	if err := os.WriteFile(script, []byte(body), 0o755); err != nil {
		t.Fatal(err)
	}
	m := New(Options{Dir: t.TempDir(), Name: "supervisor",
		Launch: func(account, resume string) (*exec.Cmd, error) { return exec.Command(script, account), nil }})
	defer m.Close()
	if err := m.SetAccount("sup", "a1"); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Say("sup", "check the runs", "core", ""); err != nil {
		t.Fatal(err)
	}
	wait(t, m, "sup", func(v View) bool { return !v.Busy && len(v.Messages) > 1 })
	ls, err := m.Limits("sup")
	if err != nil || len(ls) != 1 || ls[0].Account != "a1" || ls[0].Until.Unix() != 4102444800 {
		t.Fatalf("limits %+v %v", ls, err)
	}
}
