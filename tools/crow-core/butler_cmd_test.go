package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"crow-core/internal/butler"
)

// TestActedLog writes the action log line a call run on the owner's turn leaves (item_421 AC5).
func TestActedLog(t *testing.T) {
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
	args := strings.Join(butlerArgs("claude", "/p", "opus", "/m.json", "/s.json", "/persona.md", "", butler.OwnerMode), " ")
	for _, want := range []string{"--permission-mode bypassPermissions", "--permission-prompt-tool mcp__core__permission_prompt", "--settings /s.json", "--setting-sources user,project,local",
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
	env := strings.Join(butlerRealHomeEnv("/home/user"), " ")
	for _, want := range []string{"CDX_HOME=/home/user/.cdx", "GLAB_CONFIG_DIR=/home/user/.config/glab-cli",
		"GH_CONFIG_DIR=/home/user/.config/gh"} {
		if !strings.Contains(env, want) {
			t.Fatalf("env misses %s: %s", want, env)
		}
	}
}

// normalSession is how `crow` launches a normal cr-0w session through cdx: claude with its
// default setting sources, in the mode cdx permission `full` gives (bypass), with no --settings layer.
var normalSession = struct{ sources, mode string }{"user,project,local", "bypassPermissions"}

// AC0 (item_421): the butler loads the same settings and runs in the same mode as a normal
// cr-0w session, and its own layer adds no shell or connector rule. What asks there (the hub
// guard's hook asks) asks in the butler, in Nest.
func TestButlerPermissionsMatchANormalSession(t *testing.T) {
	args := butlerArgs("claude", "/p", "opus", "/m.json", "/s.json", "/persona.md", "", butler.OwnerMode)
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
	if _, ok := p["deny"]; ok { // merges are decided by the guards, not a blanket deny (item_458)
		t.Fatal("settings still carry a deny list")
	}
	hook := s["hooks"].(map[string]any)["PreToolUse"].([]any)[0].(map[string]any)
	if m := hook["matcher"].(string); m != "*" { // every tool: the guard asks on core and agent turns
		t.Fatalf("guard matcher %q", m)
	}
	if cmd := hook["hooks"].([]any)[0].(map[string]any)["command"].(string); cmd != "CROW_HOME='/hub' '/eng/bin/crow-butler-guard'" {
		t.Fatalf("guard %q", cmd)
	}
}

// A question past three look-ups gets what is known and an offer: only asked work starts a run (item_540).
func TestPersonaStartsNoRunForAQuestion(t *testing.T) {
	p := string(butlerPersona)
	if strings.Contains(p, "hand the rest to a background run") || !strings.Contains(p, "a question alone never starts a run") {
		t.Error("the look-up rule starts work the owner did not ask for")
	}
}
