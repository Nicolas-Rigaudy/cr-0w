package main

// The butler launcher (item_176, req_032, item_252): one `claude -p` stream-json process
// per conversation, on the account the owner picked (its cdx profile home). It runs as a
// hub session: the hub checkout is its folder (CLAUDE.md, hooks and skills load), the core
// MCP server and the account's connectors are its tools. Its permissions are a normal cr-0w
// session's (user, project and local settings, item_421) plus the core tools and its notes.

import (
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"crow-core/internal/api"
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

// claudePaths are the claude binary and the folder of the cdx profiles.
func claudePaths() (claude, profiles string, err error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", "", err
	}
	if claude = os.Getenv("CROW_CLAUDE"); claude == "" {
		if claude, err = exec.LookPath("claude"); err != nil {
			claude = filepath.Join(home, ".local", "bin", "claude")
		}
	}
	if _, err := os.Stat(claude); err != nil {
		return "", "", fmt.Errorf("claude not found (set CROW_CLAUDE): %w", err)
	}
	if profiles = os.Getenv("CROW_CDX_PROFILES"); profiles == "" {
		profiles = filepath.Join(home, ".cdx", "profiles")
	}
	return claude, profiles, nil
}

// butlerManager builds the manager, or nil (logged) when claude or the cdx profiles are
// missing: the rest of the core serves without the butler.
func butlerManager(cfg config.Config, actionLog string) (*butler.Manager, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil, err
	}
	claude, profiles, err := claudePaths()
	if err != nil {
		return nil, err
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
		args := butlerArgs(claude, profile, model, mcpFile, settingsFile, persona, resume, butler.OwnerMode)
		args = append(args, effortArgs(cfg.Butler.Effort)...)
		// glab, gh and cdx keep their config in the real home, not the profile: crow handoff
		// and cdx status find the accounts without an `env HOME=` prefix.
		forge := append(butlerRealHomeEnv(home), butlerShellEnv...)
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
	return butler.New(butler.Options{Dir: state, Launch: launch, Pick: butlerPick(cfg.Engine), LoginHint: hint, Gen: butlerGen, Threads: threads,
		OwnerBack:  ownerBack(cfg.Home, cfg.Engine),
		OwnerFirst: true, Mode: butler.OwnerMode, Acted: actedLog(actionLog), Delivered: sessionRead(profiles),
		Timed: butlerTimes(filepath.Join(state, "times.jsonl"), model, cfg.Butler.Effort)}), nil
}

// sessionRead finds which message uuids claude's session files show as read. claude writes a
// message's uuid there when it reads it; an "enqueue" line is only its arrival.
func sessionRead(profiles string) func(account, session string, uuids []string) map[string]bool {
	return func(account, session string, uuids []string) map[string]bool {
		read := map[string]bool{}
		paths, _ := filepath.Glob(filepath.Join(profiles, account, "claude-home", ".claude", "projects", "*", session+".jsonl"))
		for _, p := range paths {
			b, err := os.ReadFile(p)
			if err != nil {
				log.Printf("butler session %s: %v", session, err)
				continue
			}
			for _, line := range bytes.Split(b, []byte("\n")) {
				if bytes.Contains(line, []byte(`"operation":"enqueue"`)) {
					continue
				}
				for _, u := range uuids {
					if bytes.Contains(line, []byte(u)) {
						read[u] = true
					}
				}
			}
		}
		return read
	}
}

// actedLog records a call run on the owner's order in the core action log with the
// owner message it acted on (item_421 AC5).
func actedLog(path string) func(conv, tool, text, order string) {
	return func(conv, tool, text, order string) {
		ev := api.LiveAction{TS: time.Now().UTC().Format(time.RFC3339), Actor: "owner", Surface: "butler",
			Action: "butler_order", Target: text, Text: order, OK: true, Message: tool + " in butler conversation " + conv}
		if err := api.LogAction(path, ev); err != nil {
			log.Printf("butler order log: %v", err)
		}
	}
}

// butlerRealHomeEnv points the tools the butler's shell runs at their config in the real home.
func butlerRealHomeEnv(home string) []string {
	return []string{
		"GLAB_CONFIG_DIR=" + filepath.Join(home, ".config", "glab-cli"),
		"GH_CONFIG_DIR=" + filepath.Join(home, ".config", "gh"),
		"CDX_HOME=" + filepath.Join(home, ".cdx"),
	}
}

// butlerShellEnv moves a shell command to the background after 15 s, with nothing lost, so a
// long one never keeps the owner waiting: claude reads new messages between two calls.
var butlerShellEnv = []string{"BASH_DEFAULT_TIMEOUT_MS=15000", "BASH_MAX_TIMEOUT_MS=15000"}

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
func butlerArgs(claude, profile, model, mcpFile, settingsFile, persona, resume, mode string) []string {
	args := []string{
		"-u", "CLAUDE_CONFIG_DIR", "-u", "CLAUDE_CODE_OAUTH_TOKEN", "-u", "ANTHROPIC_API_KEY",
		"HOME=" + profile, "CLAUDE_CODE_DISABLE_AUTO_MEMORY=1", "CROW_TERMINAL=headless",
		claude, "-p",
		"--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
		"--model", model,
		"--mcp-config", mcpFile,
		"--settings", settingsFile,
		"--permission-mode", mode,
		"--permission-prompt-tool", butler.PromptTool,
		"--setting-sources", normalSettingSources,
		"--append-system-prompt-file", persona,
	}
	if resume != "" {
		args = append(args, "--resume", resume)
	}
	return args
}

// effortArgs sets the butler's reasoning effort (butler.effort in local/core.yaml, item_540).
func effortArgs(effort string) []string {
	if effort == "" {
		return nil
	}
	return []string{"--effort", effort}
}

// normalSettingSources are the settings a normal cr-0w session loads (Claude's default):
// the account's user settings, the hub's project settings and its local settings (item_421).
const normalSettingSources = "user,project,local"

// butlerSettings is the --settings layer on top of a normal session's: the core tools, writes
// to its own notes and the write guard that names the delegate path for a repo file (AC3). The
// guard also refuses merges outside personal repos (item_458). Every other call is decided as in a normal cr-0w session; what would
// prompt there goes to Nest (item_253, item_421).
func butlerSettings(home, engine, notes string) map[string]any {
	allow := append([]string{butler.ToolPrefix + "*"}, notesWrites(home, notes)...)
	guard := "CROW_HOME=" + shellQuote(home) + " " + shellQuote(filepath.Join(engine, "bin", "crow-butler-guard"))
	return map[string]any{
		"permissions": map[string]any{"allow": allow},
		"hooks": map[string]any{"PreToolUse": []any{map[string]any{
			"matcher": "*",
			"hooks":   []any{map[string]any{"type": "command", "command": guard, "timeout": 10}},
		}}},
	}
}

// notesWrites allows Edit and Write under the hub's logics/ and local/ and the vault crow folder.
func notesWrites(home, notes string) []string {
	var out []string
	for _, root := range []string{filepath.Join(home, "logics"), filepath.Join(home, "local"), notes} {
		if root == "" {
			continue
		}
		for _, t := range []string{"Edit", "Write"} {
			out = append(out, t+"(/"+root+"/**)")
		}
	}
	return out
}

// hubReadVerbs are the shell commands the supervisor runs freely: crow state, forge and
// Logics reads, git reads.
var hubReadVerbs = []string{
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

// hubDelegateVerbs start work elsewhere: a run, a repo session, a mission.
var hubDelegateVerbs = []string{
	"crow dispatch", "crow queue", "crow handoff", "crow term", "crow open", "crow mission", "crow runs stop",
	"git add", "git commit", // hub commits; crow-hub-guard asks (refused here) for a registered repo
}

// hubReadTools are the connector tools the supervisor reads with (mail, calendar, Jira,
// Confluence). Their write tools stay refused.
var hubReadTools = []string{
	"mcp__claude_ai_Gmail__search_threads", "mcp__claude_ai_Gmail__get_thread", "mcp__claude_ai_Gmail__get_message",
	"mcp__claude_ai_Google_Calendar__list_events", "mcp__claude_ai_Google_Calendar__get_event",
	"mcp__claude_ai_Google_Calendar__search_events", "mcp__claude_ai_Google_Calendar__list_calendars",
	"mcp__atlassian__getJiraIssue", "mcp__atlassian__searchJiraIssuesUsingJql", "mcp__atlassian__search",
	"mcp__atlassian__fetch", "mcp__atlassian__getConfluencePage", "mcp__atlassian__searchConfluenceUsingCql",
	"mcp__atlassian__getAccessibleAtlassianResources",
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
