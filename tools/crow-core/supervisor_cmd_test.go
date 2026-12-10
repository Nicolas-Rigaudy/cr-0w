package main

import (
	"os"
	"slices"
	"strings"
	"testing"

	"crow-core/internal/supervisor"
)

// AC2: a push is denied by the settings layer, and no prompt tool can turn a deny into an ask.
func TestSupervisorSettingsDenyPush(t *testing.T) {
	s := supervisorSettings("/hub", "/engine", "/notes", []string{"/repo"})
	p := s["permissions"].(map[string]any)
	deny, allow := p["deny"].([]string), p["allow"].([]string)
	for _, d := range []string{"Bash(git push:*)", "Bash(git merge:*)", "mcp__claude_ai_Gmail__send_message", "Bash(terraform apply:*)"} {
		if !slices.Contains(deny, d) {
			t.Errorf("deny lacks %s", d)
		}
	}
	if len(p["ask"].([]string)) != 0 {
		t.Errorf("ask %v: nobody answers an ask", p["ask"])
	}
	for _, a := range allow {
		if strings.Contains(a, "git push") {
			t.Errorf("allow has %s", a)
		}
	}
	if !slices.Contains(allow, "Write(//repo/logics/**)") || !slices.Contains(allow, "Bash(cdx send:*)") ||
		!slices.Contains(allow, "Bash(/engine/bin/crow-children event:*)") {
		t.Errorf("allow %v", allow)
	}
	hook := s["hooks"].(map[string]any)["PreToolUse"].([]any)[0].(map[string]any)
	cmd := hook["hooks"].([]any)[0].(map[string]any)["command"].(string)
	if !strings.Contains(cmd, "python3 '/engine/bin/crow-supervisor-guard'") {
		t.Errorf("hook %q", cmd)
	}
	args := supervisorArgs("claude", "/p", "sonnet", "/m", "/s", "/persona", "")
	if slices.Contains(args, "--permission-prompt-tool") || !slices.Contains(args, "--settings") {
		t.Errorf("args %v", args)
	}
	if args[6] != "HOME=/p" {
		t.Errorf("args[6] %q: the launcher inserts the forge env at 7", args[6])
	}
}

// AC4: the supervisor picks a hub-ranked account and leaves out the ones at their limit.
func TestSupervisorPickHubRankedSkipsLimited(t *testing.T) {
	engine, log := fakeAccounts(t, "echo a2")
	got, err := accountPick(engine, supervisorPickArgs, []string{"a1", "a3"})()
	if err != nil || got != "a2" {
		t.Fatalf("got %q %v", got, err)
	}
	args, _ := os.ReadFile(log)
	if !strings.Contains(string(args), "pick --scope hub --on-busy allow --provider claude --skip a1,a3") {
		t.Fatalf("args %q", args)
	}
	engine, _ = fakeAccounts(t, "echo 'crow: all at limit' >&2; exit 1")
	if _, err := accountPick(engine, supervisorPickArgs, nil)(); err == nil || !strings.Contains(err.Error(), "all at limit") {
		t.Fatalf("err %v", err)
	}
}

// AC3: near the cap the supervisor writes its own hand-off note and starts fresh from it.
func TestSupervisorPromptsNameTheHandoffNote(t *testing.T) {
	note := "/hub/local/state/supervisor/handoff.md"
	if w := supervisor.WrapPrompt(note)(121000, 120000); !strings.Contains(w, note) {
		t.Errorf("wrap %q", w)
	}
	if f := supervisor.FreshPrompt(note)(); !strings.Contains(f, note) {
		t.Errorf("fresh %q", f)
	}
}

func TestSupervisorOffSwitch(t *testing.T) {
	if !supervisorOff(func(string) string { return "off" }) || supervisorOff(func(string) string { return "" }) {
		t.Fatal("CROW_SUPERVISOR=off")
	}
}
