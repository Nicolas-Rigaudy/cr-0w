package main

// The butler launcher (item_176, req_032, item_252): one `claude -p` stream-json process
// per conversation, on the account the owner picked (its cdx profile home). It runs as a
// hub session: the hub checkout is its folder (CLAUDE.md, hooks and skills load), the core
// MCP server and the account's connectors are its tools, and a settings layer bounds them:
// reads anywhere, read-only shell verbs, delegation verbs, writes to its own notes only.

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"crow-core/internal/butler"
	"crow-core/internal/config"

	"gopkg.in/yaml.v3"
)

//go:embed internal/butler/persona.md
var butlerPersona []byte

var accountName = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}$`)

// butlerPickArgs picks the auto account among the accounts claude runs: the butler drives `claude -p`,
// so a live session on the account is no block (allow).
var butlerPickArgs = []string{"pick", "--on-busy", "allow", "--provider", "claude"}

// butlerManager builds the manager, or nil (logged) when claude or the cdx profiles are
// missing: the rest of the core serves without the butler.
func butlerManager(cfg config.Config) (*butler.Manager, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil, err
	}
	claude := os.Getenv("CROW_CLAUDE")
	if claude == "" {
		if p, err := exec.LookPath("claude"); err == nil {
			claude = p
		} else {
			claude = filepath.Join(home, ".local", "bin", "claude")
		}
	}
	if _, err := os.Stat(claude); err != nil {
		return nil, fmt.Errorf("claude not found (set CROW_CLAUDE): %w", err)
	}
	profiles := os.Getenv("CROW_CDX_PROFILES")
	if profiles == "" {
		profiles = filepath.Join(home, ".cdx", "profiles")
	}
	self, err := os.Executable()
	if err != nil {
		return nil, err
	}
	state := filepath.Join(cfg.Home, "local", "state", "butler")
	if err := os.MkdirAll(state, 0o700); err != nil {
		return nil, err
	}
	notes, _ := config.NotesDir(cfg)
	// Every core that shares this state folder (the service, a test build) launches its own
	// binary as the MCP server: the files are named after the binary and rewritten at each
	// launch, so one core never points another's butler at a binary that may be gone.
	sum := sha256.Sum256([]byte(self))
	tag := hex.EncodeToString(sum[:4])
	persona := filepath.Join(state, "persona-"+tag+".md")
	mcpFile := filepath.Join(state, "core-mcp-"+tag+".json")
	settingsFile := filepath.Join(state, "settings-"+tag+".json")
	settingsMap := butlerSettings(cfg.Home, cfg.Engine, notes)
	settingsMap["permissions"].(map[string]any)["additionalDirectories"] = butlerReadDirs(cfg, notes)
	settings, _ := json.MarshalIndent(settingsMap, "", "  ")
	mcp, _ := json.Marshal(map[string]any{"mcpServers": map[string]any{"core": map[string]any{
		"command": self, "args": []string{"mcp"},
		"env": map[string]string{"CROW_HOME": cfg.Home, "CROW_ENGINE": cfg.Engine},
	}}})
	writeLaunchFiles := func() error {
		if err := os.WriteFile(persona, butlerPersona, 0o600); err != nil {
			return err
		}
		if err := os.WriteFile(settingsFile, settings, 0o600); err != nil {
			return err
		}
		return os.WriteFile(mcpFile, mcp, 0o600)
	}
	if err := writeLaunchFiles(); err != nil {
		return nil, err
	}
	model := os.Getenv("CROW_BUTLER_MODEL")
	if model == "" {
		model = "opus"
	}
	launch := func(account, resume string) (*exec.Cmd, error) {
		if !accountName.MatchString(account) {
			return nil, fmt.Errorf("account %q: bad name", account)
		}
		profile := filepath.Join(profiles, account, "claude-home")
		if _, err := os.Stat(profile); err != nil {
			return nil, fmt.Errorf("no cdx profile for account %s", account)
		}
		if err := writeLaunchFiles(); err != nil {
			return nil, err
		}
		args := butlerArgs(claude, profile, model, mcpFile, settingsFile, persona, resume)
		// glab, gh and cdx keep their config in the real home, not the profile: crow handoff
		// and cdx status find the accounts without an `env HOME=` prefix.
		forge := butlerRealHomeEnv(home)
		args = append(args[:7:7], append(forge, args[7:]...)...)
		cmd := exec.Command("env", args...)
		cmd.Dir = cfg.Home
		return cmd, nil
	}
	hint := func(account string) string {
		return butlerLoginCmd(claude, filepath.Join(profiles, account, "claude-home"))
	}
	threads := ""
	if notes != "" {
		threads = filepath.Join(notes, "Open Threads.md")
	}
	return butler.New(butler.Options{Dir: state, Launch: launch, Pick: butlerPick(cfg.Engine), LoginHint: hint, Gen: butlerGen, Threads: threads}), nil
}

// butlerRealHomeEnv points the tools the butler's shell runs at their config in the real home.
func butlerRealHomeEnv(home string) []string {
	return []string{
		"GLAB_CONFIG_DIR=" + filepath.Join(home, ".config", "glab-cli"),
		"GH_CONFIG_DIR=" + filepath.Join(home, ".config", "gh"),
		"CDX_HOME=" + filepath.Join(home, ".cdx"),
	}
}

// butlerLoginCmd signs an account's profile in again with the same environment the butler
// runs under, so the login lands where the butler reads it.
func butlerLoginCmd(claude, profile string) string {
	return "env -u CLAUDE_CONFIG_DIR -u CLAUDE_CODE_OAUTH_TOKEN HOME=" + profile + " " + claude + " auth login"
}

// butlerPick returns the auto account picker: the last word crow-accounts prints, or an
// error that says no account can run the butler, with the reasons crow-accounts gave.
func butlerPick(engine string) func() (string, error) {
	return func() (string, error) {
		out, err := exec.Command(filepath.Join(engine, "bin", "crow-accounts"), butlerPickArgs...).Output()
		lines := strings.Fields(strings.TrimSpace(string(out)))
		if err == nil && len(lines) > 0 {
			return lines[len(lines)-1], nil
		}
		why := fmt.Sprintf("crow-accounts pick: %v", err)
		var ee *exec.ExitError
		if errors.As(err, &ee) && len(ee.Stderr) > 0 {
			why = strings.TrimSpace(string(ee.Stderr))
		}
		return "", errors.New("no account can run the butler: " + why)
	}
}

// butlerGen names the launch shape. A session made under an older one (the empty folder,
// core tools only) is not resumed: the transcript seeds a hub session instead.
const butlerGen = "hub-1"

// butlerArgs is the `env` command line: the account's profile as HOME (so the account
// shows in the launch args, AC7), then claude with the settings layer; asks go to core (item_253).
func butlerArgs(claude, profile, model, mcpFile, settingsFile, persona, resume string) []string {
	args := []string{
		"-u", "CLAUDE_CONFIG_DIR", "-u", "CLAUDE_CODE_OAUTH_TOKEN", "-u", "ANTHROPIC_API_KEY",
		"HOME=" + profile, "CLAUDE_CODE_DISABLE_AUTO_MEMORY=1", "CROW_TERMINAL=headless",
		claude, "-p",
		"--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
		"--model", model,
		"--mcp-config", mcpFile,
		"--settings", settingsFile,
		"--permission-mode", butler.PermissionMode,
		"--permission-prompt-tool", butler.PromptTool,
		"--setting-sources", "project,local",
		"--append-system-prompt-file", persona,
	}
	if resume != "" {
		args = append(args, "--resume", resume)
	}
	return args
}

// butlerReadVerbs are the shell commands the butler runs freely: crow state, forge and
// Logics reads, git reads. Anything else in the shell is asked of the owner in Nest (item_253).
var butlerReadVerbs = []string{
	"crow runs", "crow report", "crow ls", "crow json", "crow doctor", "crow usage", "crow activity",
	"crow notes", "crow note", "crow mission list", "crow mission show", "crow inbox list", "crow inbox show",
	"crow projects", "crow modules", "crow version", "crow work", "crow core dump",
	"crow-activity", "crow-forge-read", "crow-state", "crow-ctx", "crow-accounts",
	"logics-manager",
	"git log", "git status", "git diff", "git show", "git branch", "git rev-parse", "git ls-files", "git blame",
	"glab mr view", "glab mr list", "glab mr diff", "glab issue view", "glab issue list",
	"glab ci trace", "glab ci view", "glab ci get", "glab ci list", "glab ci status",
	"gh pr view", "gh pr list", "gh pr diff", "gh pr checks", "gh run list", "gh run view", "gh issue view", "gh issue list",
	"gh workflow list", "gh workflow view",
	"cd", "ls", "cat", "head", "tail", "wc", "grep", "rg", "find", "date", "jq", "pwd",
	"cdx status", "journalctl --user", "systemctl --user status", "systemctl --user is-active",
}

// butlerDelegateVerbs start work elsewhere: a run, a repo session, a mission.
var butlerDelegateVerbs = []string{
	"crow dispatch", "crow handoff", "crow term", "crow open", "crow mission", "crow runs stop",
	"git add", "git commit", // hub commits; crow-hub-guard asks (refused here) for a registered repo
}

// butlerReadTools are the connector tools the butler reads with (mail, calendar, Jira,
// Confluence). Their write tools stay refused.
var butlerReadTools = []string{
	"mcp__claude_ai_Gmail__search_threads", "mcp__claude_ai_Gmail__get_thread", "mcp__claude_ai_Gmail__get_message",
	"mcp__claude_ai_Google_Calendar__list_events", "mcp__claude_ai_Google_Calendar__get_event",
	"mcp__claude_ai_Google_Calendar__search_events", "mcp__claude_ai_Google_Calendar__list_calendars",
	"mcp__atlassian__getJiraIssue", "mcp__atlassian__searchJiraIssuesUsingJql", "mcp__atlassian__search",
	"mcp__atlassian__fetch", "mcp__atlassian__getConfluencePage", "mcp__atlassian__searchConfluenceUsingCql",
	"mcp__atlassian__getAccessibleAtlassianResources",
}

// butlerSettings is the --settings layer: what the butler may do without asking, and the
// write guard that names the delegate path for a repo file (AC3).
func butlerSettings(home, engine, notes string) map[string]any {
	allow := []string{"Read", "Grep", "Glob", "ToolSearch", "TodoWrite", butler.ToolPrefix + "*"}
	for _, v := range append(append([]string{}, butlerReadVerbs...), butlerDelegateVerbs...) {
		allow = append(allow, "Bash("+v+":*)")
		if strings.HasPrefix(v, "crow") {
			allow = append(allow, "Bash("+filepath.Join(engine, "bin", v)+":*)", "Bash(bin/"+v+":*)")
		}
	}
	allow = append(allow, butlerReadTools...)
	for _, root := range []string{filepath.Join(home, "logics"), filepath.Join(home, "local"), notes} {
		if root == "" {
			continue
		}
		for _, t := range []string{"Edit", "Write"} {
			allow = append(allow, t+"(/"+root+"/**)")
		}
	}
	// Ask: the owner sees the exact call in Nest and taps Allow or Deny (item_253). Forge
	// reads behind `env HOME=` and `glab api`/`gh api` GETs are allowed by the guard hook;
	// an ask rule here would override it, so API writes reach the prompt as unlisted calls.
	ask := []string{
		"Bash(git push:*)", "Bash(git rebase:*)", "Bash(git reset:*)",
		"Bash(glab mr create:*)", "Bash(gh pr create:*)",
		"Bash(glab mr update:*)", "Bash(glab mr note:*)", "Bash(glab mr approve:*)",
		"Bash(gh pr comment:*)", "Bash(gh pr review:*)", "Bash(gh pr edit:*)",
		"Bash(glab ci retry:*)", "Bash(glab ci cancel:*)", "Bash(glab ci run:*)", "Bash(glab ci delete:*)",
		"Bash(gh run rerun:*)", "Bash(gh run cancel:*)", "Bash(gh workflow run:*)",
		"mcp__claude_ai_Gmail__send_message", "mcp__claude_ai_Gmail__reply", "mcp__claude_ai_Gmail__forward",
	}
	deny := []string{"Bash(git merge:*)", "Bash(glab mr merge:*)", "Bash(gh pr merge:*)"}
	guard := "CROW_HOME=" + shellQuote(home) + " " + shellQuote(filepath.Join(engine, "bin", "crow-butler-guard"))
	return map[string]any{
		"permissions": map[string]any{"allow": allow, "ask": ask, "deny": deny},
		"hooks": map[string]any{"PreToolUse": []any{map[string]any{
			"matcher": "Edit|Write|MultiEdit|NotebookEdit|Bash",
			"hooks":   []any{map[string]any{"type": "command", "command": guard, "timeout": 10}},
		}}},
	}
}

// butlerReadDirs are the folders the butler's shell reads besides the hub: every
// registered project and the vault. Writes there stay refused by the guard.
func butlerReadDirs(cfg config.Config, notes string) []string {
	var reg struct {
		Vault    struct{ Path string }   `yaml:"vault"`
		Projects []struct{ Path string } `yaml:"projects"`
	}
	dirs := []string{}
	if b, err := os.ReadFile(cfg.Projects); err == nil && yaml.Unmarshal(b, &reg) == nil {
		for _, p := range append([]struct{ Path string }{{reg.Vault.Path}}, reg.Projects...) {
			if p.Path != "" && p.Path != cfg.Home && !slices.Contains(dirs, p.Path) {
				dirs = append(dirs, p.Path)
			}
		}
	}
	if notes != "" && !slices.Contains(dirs, notes) {
		dirs = append(dirs, notes)
	}
	return dirs
}

func shellQuote(s string) string { return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'" }
