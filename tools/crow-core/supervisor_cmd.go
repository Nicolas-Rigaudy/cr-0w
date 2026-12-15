package main

// The supervisor launcher (item_412): a long-lived `claude -p` session on the butler manager,
// on the hub-ranked account with quota. It runs unattended: no permission prompt tool, so
// whatever its settings do not allow is refused, and crow-supervisor-guard denies push,
// merge, mail, Teams and int/prod infra outright.

import (
	"context"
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
	"slices"
	"strings"
	"time"

	"crow-core/internal/butler"
	"crow-core/internal/config"
	"crow-core/internal/hubfeed"
	"crow-core/internal/supervisor"
)

//go:embed internal/supervisor/persona.md
var supervisorPersona []byte

// supervisorPickArgs pick the hub-ranked claude account with quota left.
var supervisorPickArgs = []string{"pick", "--scope", "hub", "--on-busy", "allow", "--provider", "claude"}

// supervisorGen names the supervisor launch shape.
const supervisorGen = "supervisor-1"

// supervisorDrain is how long a core stop waits for a supervisor turn.
const supervisorDrain = 10 * time.Minute

// supervisorOff reports whether the owner turned the supervisor off (CROW_SUPERVISOR=off).
func supervisorOff(getenv func(string) string) bool { return getenv("CROW_SUPERVISOR") == "off" }

// startSupervisor builds the supervisor and its controller and runs it until ctx ends.
// It returns nil (logged) when the supervisor cannot run here.
// started runs after each session start (serve hands it the waiting events).
func startSupervisor(ctx context.Context, cfg config.Config, started func()) (*supervisor.Controller, *butler.Manager) {
	if supervisorOff(os.Getenv) {
		log.Printf("supervisor off (CROW_SUPERVISOR=off)")
		return nil, nil
	}
	hours, err := hubfeed.ParseHours(os.Getenv("CROW_SUPERVISOR_HOURS"))
	if err != nil {
		log.Printf("supervisor off: %v", err)
		return nil, nil
	}
	m, err := supervisorManager(cfg)
	if err != nil {
		log.Printf("supervisor off: %v", err)
		return nil, nil
	}
	c := &supervisor.Controller{Agent: m, Hours: hours, Started: started}
	go c.Run(ctx, time.Minute, log.Printf)
	return c, m
}

// supervisorManager builds the supervisor's manager: its own state folder, persona,
// settings layer and hand-off note.
func supervisorManager(cfg config.Config) (*butler.Manager, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return nil, err
	}
	claude, err := claudePath(home)
	if err != nil {
		return nil, err
	}
	profiles := os.Getenv("CROW_CDX_PROFILES")
	if profiles == "" {
		profiles = filepath.Join(home, ".cdx", "profiles")
	}
	self, err := os.Executable()
	if err != nil {
		return nil, err
	}
	state := filepath.Join(cfg.Home, "local", "state", "supervisor")
	if err := os.MkdirAll(state, 0o700); err != nil {
		return nil, err
	}
	notes, _ := config.NotesDir(cfg)
	sum := sha256.Sum256([]byte(self)) // one set of launch files per core binary, as the butler
	tag := hex.EncodeToString(sum[:4])
	persona := filepath.Join(state, "persona-"+tag+".md")
	mcpFile := filepath.Join(state, "core-mcp-"+tag+".json")
	settingsFile := filepath.Join(state, "settings-"+tag+".json")
	handoff := filepath.Join(state, "handoff.md")
	dirs := butlerReadDirs(cfg, notes)
	s, err := supervisorSettings(cfg.Home, cfg.Engine, notes, dirs)
	if err != nil {
		return nil, err
	}
	s["permissions"].(map[string]any)["additionalDirectories"] = dirs
	settings, _ := json.MarshalIndent(s, "", "  ")
	mcp, _ := json.Marshal(map[string]any{"mcpServers": map[string]any{"core": map[string]any{
		"command": self, "args": []string{"mcp"},
		"env": map[string]string{"CROW_HOME": cfg.Home, "CROW_ENGINE": cfg.Engine},
	}}})
	write := func() error {
		for p, b := range map[string][]byte{persona: supervisorPersona, settingsFile: settings, mcpFile: mcp} {
			if err := os.WriteFile(p, b, 0o600); err != nil {
				return err
			}
		}
		return nil
	}
	if err := write(); err != nil {
		return nil, err
	}
	model := os.Getenv("CROW_SUPERVISOR_MODEL")
	if model == "" {
		model = "sonnet"
	}
	launch := func(account, resume string) (*exec.Cmd, error) {
		if !accountName.MatchString(account) {
			return nil, fmt.Errorf("account %q: bad name", account)
		}
		profile := filepath.Join(profiles, account, "claude-home")
		if _, err := os.Stat(profile); err != nil {
			return nil, fmt.Errorf("no cdx profile for account %s", account)
		}
		if err := write(); err != nil {
			return nil, err
		}
		args := supervisorArgs(claude, profile, model, mcpFile, settingsFile, persona, resume)
		args = append(args[:7:7], append(butlerRealHomeEnv(home), args[7:]...)...)
		cmd := exec.Command("env", args...)
		cmd.Dir = cfg.Home
		return cmd, nil
	}
	return butler.New(butler.Options{Dir: state, Launch: launch, Name: "supervisor", Gen: supervisorGen, Mode: butler.OwnerMode,
		Idle: 12 * time.Hour, Pick: accountPick(cfg.Engine, supervisorPickArgs, nil),
		PickSkip: func(skip []string) (string, error) { return accountPick(cfg.Engine, supervisorPickArgs, skip)() },
		Wrap:     supervisor.WrapPrompt(handoff), Fresh: supervisor.FreshPrompt(handoff),
		LoginHint: func(account string) string {
			return butlerLoginCmd(claude, filepath.Join(profiles, account, "claude-home"))
		}}), nil
}

// claudePath finds the claude binary (CROW_CLAUDE first).
func claudePath(home string) (string, error) {
	claude := os.Getenv("CROW_CLAUDE")
	if claude == "" {
		if p, err := exec.LookPath("claude"); err == nil {
			claude = p
		} else {
			claude = filepath.Join(home, ".local", "bin", "claude")
		}
	}
	if _, err := os.Stat(claude); err != nil {
		return "", fmt.Errorf("claude not found (set CROW_CLAUDE): %w", err)
	}
	return claude, nil
}

// accountPick runs crow-accounts pick with args, leaving out skip.
func accountPick(engine string, args, skip []string) func() (string, error) {
	return func() (string, error) {
		a := slices.Clone(args)
		if len(skip) > 0 {
			a = append(a, "--skip", strings.Join(skip, ","))
		}
		out, err := exec.Command(filepath.Join(engine, "bin", "crow-accounts"), a...).Output()
		words := strings.Fields(strings.TrimSpace(string(out)))
		if err == nil && len(words) > 0 {
			return words[len(words)-1], nil
		}
		why := fmt.Sprintf("crow-accounts pick: %v", err)
		var ee *exec.ExitError
		if errors.As(err, &ee) && len(ee.Stderr) > 0 {
			why = strings.TrimSpace(string(ee.Stderr))
		}
		return "", errors.New("no account can run the supervisor: " + why)
	}
}

// supervisorArgs is the butler command line in bypass mode without the permission prompt tool
// (item_448): it acts freely except on the shared risky list, which its deny rules and guard refuse.
func supervisorArgs(claude, profile, model, mcpFile, settingsFile, persona, resume string) []string {
	args := butlerArgs(claude, profile, model, mcpFile, settingsFile, persona, resume, butler.OwnerMode)
	if i := slices.Index(args, "--permission-prompt-tool"); i >= 0 {
		args = slices.Delete(args, i, i+2)
	}
	return args
}

// supervisorVerbs are what the supervisor runs besides the butler's read and delegate verbs.
var supervisorVerbs = []string{
	"cdx send", "cdx conversation",
	"crow children", "crow-children event", "crow-children queue", // each instruction to a child is recorded (item_413)
	"crow ask", "crow-supervise", // unblock children, relay owner decisions, file done reports (item_414)
	"git config user.email", "git config user.name", "git config core.hooksPath",
	"git worktree list", "git worktree prune", "git worktree repair",
}

// riskyDeny is the deny layer of the shared risky list (<engine>/share/risky-actions.json, item_448),
// the one background runs get: each Bash prefix also as `rtk <prefix>`, then the denied tools.
func riskyDeny(engine string) ([]string, error) {
	b, err := os.ReadFile(filepath.Join(engine, "share", "risky-actions.json"))
	if err != nil {
		return nil, fmt.Errorf("risky list: %w", err)
	}
	var doc struct {
		Prefixes []string `json:"deny_prefixes"`
		Tools    []string `json:"deny_tools"`
	}
	if err := json.Unmarshal(b, &doc); err != nil {
		return nil, fmt.Errorf("risky list: %w", err)
	}
	if len(doc.Prefixes) == 0 {
		return nil, errors.New("risky list: no deny_prefixes")
	}
	var out []string
	for _, p := range doc.Prefixes {
		out = append(out, "Bash("+p+":*)", "Bash(rtk "+p+":*)")
	}
	return append(out, doc.Tools...), nil
}

// supervisorSettings is the --settings layer: reads anywhere, crow and repair verbs, writes to
// the hub notes and every project's logics/, the shared risky deny list and the guard hook.
// The session runs in bypass mode: the deny list and the guard are what refuse.
func supervisorSettings(home, engine, notes string, projects []string) (map[string]any, error) {
	deny, err := riskyDeny(engine)
	if err != nil {
		return nil, err
	}
	s := butlerSettings(home, engine, notes)
	p := s["permissions"].(map[string]any)
	allow := append([]string{"Read", "Grep", "Glob", "ToolSearch", "TodoWrite"}, p["allow"].([]string)...)
	verbs := append(append(append([]string{}, hubReadVerbs...), hubDelegateVerbs...), supervisorVerbs...)
	for _, v := range verbs {
		allow = append(allow, "Bash("+v+":*)")
		if strings.HasPrefix(v, "crow") {
			allow = append(allow, "Bash("+filepath.Join(engine, "bin", v)+":*)", "Bash(bin/"+v+":*)")
		}
	}
	allow = append(allow, hubReadTools...)
	for _, dir := range projects {
		for _, t := range []string{"Edit", "Write"} {
			allow = append(allow, t+"(/"+filepath.Join(dir, "logics")+"/**)")
		}
	}
	p["allow"], p["ask"], p["deny"] = allow, []string{}, deny
	guard := "CROW_HOME=" + shellQuote(home) + " python3 " + shellQuote(filepath.Join(engine, "bin", "crow-supervisor-guard"))
	s["hooks"] = map[string]any{"PreToolUse": []any{map[string]any{
		"matcher": ".*",
		"hooks":   []any{map[string]any{"type": "command", "command": guard, "timeout": 10}},
	}}}
	return s, nil
}
