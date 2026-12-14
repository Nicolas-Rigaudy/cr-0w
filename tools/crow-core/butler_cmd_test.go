package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// TestOwnerOrderWiring runs the real bin/crow_approval.py and writes the action log line
// an owner order leaves (item_421 AC1, AC4, AC5).
func TestOwnerOrderWiring(t *testing.T) {
	if _, err := exec.LookPath("python3"); err != nil {
		t.Skip("python3 not found")
	}
	engine, _ := filepath.Abs("../..")
	order := ownerOrder(engine)
	for cmd, want := range map[string]bool{
		"glab ci retry 4512": true, "ls ; cat a": true,
		"git push origin main": false, "glab mr merge 3": false, "ls ; rm x": false,
	} {
		in, _ := json.Marshal(map[string]string{"command": cmd})
		if got := order("Bash", in); got != want {
			t.Errorf("%q: %v, want %v", cmd, got, want)
		}
	}
	path := filepath.Join(t.TempDir(), "actions.jsonl")
	actedLog(path)("main", "Bash", "glab ci retry 4512", "retry the failed job")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var ev map[string]any
	if err := json.Unmarshal(raw, &ev); err != nil {
		t.Fatal(err)
	}
	if ev["action"] != "butler_order" || ev["target"] != "glab ci retry 4512" || ev["text"] != "retry the failed job" || ev["actor"] != "owner" {
		t.Fatalf("log %v", ev)
	}
}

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
	for _, want := range []string{"--permission-mode default", "--permission-prompt-tool mcp__core__permission_prompt", "--settings /s.json", "--setting-sources user,project,local",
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

// normalSession is how `crow` launches a normal cr-0w session through cdx: claude with its
// default setting sources and permission mode, and no --settings layer.
var normalSession = struct{ sources, mode string }{"user,project,local", "default"}

// AC0 (item_421): the butler loads the same settings as a normal cr-0w session, and its own layer
// adds no shell or connector rule: a call prompts in the butler only where it prompts there.
func TestButlerPermissionsMatchANormalSession(t *testing.T) {
	args := butlerArgs("claude", "/p", "opus", "/m.json", "/s.json", "/persona.md", "")
	flag := func(name string) string {
		i := slices.Index(args, name)
		if i < 0 || i+1 >= len(args) {
			t.Fatalf("args miss %s: %v", name, args)
		}
		return args[i+1]
	}
	if got := flag("--setting-sources"); got != normalSession.sources {
		t.Fatalf("setting sources %q, a normal session loads %q", got, normalSession.sources)
	}
	if got := flag("--permission-mode"); got != normalSession.mode {
		t.Fatalf("permission mode %q, a normal session runs %q", got, normalSession.mode)
	}
	p := butlerSettings("/hub", "/eng", "/vault/CR-0W")["permissions"].(map[string]any)
	if _, ok := p["ask"]; ok {
		t.Fatalf("butler layer keeps an ask list: %v", p["ask"])
	}
	for _, a := range p["allow"].([]string) {
		if strings.HasPrefix(a, "Bash(") || strings.HasPrefix(a, "mcp__claude_ai_") || strings.HasPrefix(a, "mcp__atlassian") {
			t.Fatalf("butler layer allows %s beyond a normal session", a)
		}
	}
}

func TestButlerSettingsWriteOnlyItsNotes(t *testing.T) {
	s := butlerSettings("/hub", "/eng", "/vault/CR-0W")
	p := s["permissions"].(map[string]any)
	allow := strings.Join(p["allow"].([]string), "\n")
	for _, want := range []string{"Edit(//hub/logics/**)", "Write(//hub/local/**)", "Write(//vault/CR-0W/**)", "mcp__core__*"} {
		if !strings.Contains(allow, want) {
			t.Fatalf("allow misses %s", want)
		}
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
