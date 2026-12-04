package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// fakeAccounts writes engine/bin/crow-accounts that logs its args, then runs body.
func fakeAccounts(t *testing.T, body string) (engine, log string) {
	t.Helper()
	engine = t.TempDir()
	log = filepath.Join(engine, "args")
	bin := filepath.Join(engine, "bin")
	if err := os.MkdirAll(bin, 0o755); err != nil {
		t.Fatal(err)
	}
	script := "#!/bin/sh\necho \"$@\" > " + log + "\n" + body + "\n"
	if err := os.WriteFile(filepath.Join(bin, "crow-accounts"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return engine, log
}

func TestButlerPickAsksForAClaudeAccount(t *testing.T) {
	engine, log := fakeAccounts(t, "echo 'crow: using cl' >&2; echo cl")
	got, err := butlerPick(engine)()
	if err != nil || got != "cl" {
		t.Fatalf("got %q %v", got, err)
	}
	args, _ := os.ReadFile(log)
	if !strings.Contains(string(args), "pick --on-busy allow --provider claude") {
		t.Fatalf("args %q", args)
	}
}

func TestButlerPickWithNoClaudeAccountSaysWhy(t *testing.T) {
	engine, _ := fakeAccounts(t, "echo 'crow: no allowed account runs claude (cx: runs codex).' >&2; exit 1")
	_, err := butlerPick(engine)()
	if err == nil || !strings.HasPrefix(err.Error(), "no account can run the butler: ") || !strings.Contains(err.Error(), "cx: runs codex") {
		t.Fatalf("err %v", err)
	}
}

func TestButlerRunsAsHubSession(t *testing.T) {
	args := strings.Join(butlerArgs("claude", "/p", "opus", "/m.json", "/s.json", "/persona.md", ""), " ")
	for _, want := range []string{"--permission-mode default", "--permission-prompt-tool mcp__core__permission_prompt", "--settings /s.json", "--setting-sources project,local",
		"--append-system-prompt-file /persona.md", "CROW_TERMINAL=headless"} {
		if !strings.Contains(args, want) {
			t.Fatalf("args miss %q: %s", want, args)
		}
	}
	for _, gone := range []string{"--tools", "--strict-mcp-config", "--system-prompt-file", "--disable-slash-commands"} {
		if strings.Contains(args, gone) {
			t.Fatalf("args keep %q: %s", gone, args)
		}
	}
}

// The butler's shell finds the cdx accounts without an `env HOME=` prefix (04/12 bug).
func TestButlerRealHomeEnvPinsCdx(t *testing.T) {
	env := strings.Join(butlerRealHomeEnv("/home/owner"), " ")
	for _, want := range []string{"CDX_HOME=/home/owner/.cdx", "GLAB_CONFIG_DIR=/home/owner/.config/glab-cli",
		"GH_CONFIG_DIR=/home/owner/.config/gh"} {
		if !strings.Contains(env, want) {
			t.Fatalf("env misses %s: %s", want, env)
		}
	}
}

func TestButlerSettingsFreeLaunchAndStatusVerbs(t *testing.T) {
	allow := strings.Join(butlerSettings("/hub", "/eng", "")["permissions"].(map[string]any)["allow"].([]string), "\n")
	for _, want := range []string{"Bash(crow handoff:*)", "Bash(bin/crow open:*)", "Bash(crow mission:*)",
		"Bash(cdx status:*)", "Bash(journalctl --user:*)", "Bash(systemctl --user is-active:*)"} {
		if !strings.Contains(allow, want) {
			t.Fatalf("allow misses %s", want)
		}
	}
	for _, gone := range []string{"Bash(systemctl --user:*)", "Bash(cdx:*)", "Bash(rm"} {
		if strings.Contains(allow, gone) {
			t.Fatalf("allow holds %s", gone)
		}
	}
}

func TestButlerSettingsWriteOnlyItsNotes(t *testing.T) {
	s := butlerSettings("/hub", "/eng", "/vault/CR-0W")
	p := s["permissions"].(map[string]any)
	allow := strings.Join(p["allow"].([]string), "\n")
	for _, want := range []string{"Edit(//hub/logics/**)", "Write(//vault/CR-0W/**)", "Bash(crow dispatch:*)",
		"Bash(/eng/bin/crow-forge-read:*)", "mcp__core__*", "Read"} {
		if !strings.Contains(allow, want) {
			t.Fatalf("allow misses %s", want)
		}
	}
	if strings.Contains(allow, "Bash(git push") || strings.Contains(allow, "send_message") {
		t.Fatal("allow holds a write verb")
	}
	for _, want := range []string{"Bash(glab ci trace:*)", "Bash(glab ci view:*)", "Bash(glab ci get:*)",
		"Bash(glab ci list:*)", "Bash(gh run view:*)", "Bash(gh pr checks:*)"} {
		if !strings.Contains(allow, want) {
			t.Fatalf("allow misses forge read %s", want)
		}
	}
	// A bare `glab ci` prefix would let retry, cancel and run through; API calls go through the guard.
	for _, gone := range []string{"Bash(glab ci:*)", "Bash(glab api", "Bash(gh api", "Bash(glab mr note",
		"Bash(glab ci retry", "Bash(gh run rerun"} {
		if strings.Contains(allow, gone) {
			t.Fatalf("allow holds %s", gone)
		}
	}
	ask := strings.Join(p["ask"].([]string), "\n")
	if !strings.Contains(ask, "Bash(git push:*)") || !strings.Contains(ask, "send_message") {
		t.Fatal("push and mail sends are not asked")
	}
	for _, want := range []string{"Bash(glab mr update:*)", "Bash(glab mr note:*)", "Bash(glab mr approve:*)",
		"Bash(glab ci retry:*)", "Bash(glab ci cancel:*)", "Bash(glab ci run:*)", "Bash(gh run rerun:*)",
		"Bash(gh run cancel:*)"} {
		if !strings.Contains(ask, want) {
			t.Fatalf("ask misses %s", want)
		}
	}
	// An ask rule would override the guard's allow for API GETs.
	if strings.Contains(ask, "api:") {
		t.Fatal("ask holds an api rule")
	}
	deny := strings.Join(p["deny"].([]string), "\n")
	if !strings.Contains(deny, "Bash(git merge:*)") || strings.Contains(deny, "git push") {
		t.Fatal("merge not denied, or push still denied")
	}
	hook := s["hooks"].(map[string]any)["PreToolUse"].([]any)[0].(map[string]any)
	if m := hook["matcher"].(string); !strings.Contains(m, "Bash") || !strings.Contains(m, "Edit") {
		t.Fatalf("guard matcher %q", m)
	}
	if cmd := hook["hooks"].([]any)[0].(map[string]any)["command"].(string); cmd != "CROW_HOME='/hub' '/eng/bin/crow-butler-guard'" {
		t.Fatalf("guard %q", cmd)
	}
}
