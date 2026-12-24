// Command crow-core is the mission core of crow (adr_001): the event logs, the store
// rebuilt from them and, in later items, the tick. It is a one-shot binary that the
// Python CLI runs through `crow core`; `crow core serve` runs it as the HTTP service.
package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"

	"crow-core/contract"
	"crow-core/internal/api"
	"crow-core/internal/config"
	"crow-core/internal/mission"
	"crow-core/internal/project"
	"crow-core/internal/store"
)

const usage = `usage: crow-core <command>

  append            read one event (JSON) on stdin, append it to its mission log, sync the store
                    (ts defaults to now)
  sync [mission]    apply the new events of one mission, or of every mission
  rebuild           empty the store and replay every event log
  dump              print every mission, run and inbox row as JSON
  mission new --goal G --kind K --project P --end-state E [--key K] [--scope S]
              [--data-class D] [--gates a,b] [--autonomy A] [--json]
  mission ensure --project P --end-state E [--logics REF] [--goal G] [--json]
                    the linked mission of a handoff or dispatch: reused by project and
                    Logics ref (else end state), created running with no core run
  mission list [--json]
  mission show <id|prefix> [--json]
  mission stop <id|prefix> [--json]    stop the live run of a running mission
  mission cancel <id|prefix> [--reason R] [--json]
  mission brief <id|prefix> [--write]   print the brief a run reads first, or write brief.md
  steer <id|prefix> "text" [--json]     leave a note the mission reads once: mid-run on a fresh
                    run, else at the start of its next round
  inbox list [--json] [--all]           open items, oldest first (--all: answered too)
  inbox show <item|prefix> [--json]     block summary, questions, options and artifacts
  inbox answer <item|prefix> <verb> [words] [--json]
                    answer with a gate verb, or with plain words for a question
  inbox hide <item|prefix> [--json]     drop an open item without answering it
  ask post --title T --summary S --question Q [--option "label::rationale" ...] [--recommend N]
           [--multi] [--other] [--attach FILE ...] [--project P] [--json]
                    put a question in the owner's inbox (summary always; a choice needs
                    --recommend and a rationale per option); the asking cdx session
                    (CDX_SESSION_NAME, CDX_AGENT_PID) gets the answer as the owner's words
  ask wait <id> [--timeout S] [--json]  block until answered, print the answer as JSON
  ask show|cancel <id> [--json]         ask list [--all] [--json]
  approve push [--repo R] [--remote origin] [--branch B] [--force-with-lease] [--timeout S]
                    show the branch, remote and commits in the owner's inbox, push that commit on Approve
  approve run --action mr|mail|teams --target T --text-file F -- <command with @text>
                    show the text and the command, run it on Approve with the text in place of @text
  approve request --action push|mr|mail|teams --target T --text-file F [--diff-ref R]
                    same, print the answer as JSON and run nothing; exit 1 unless approved
  approve list [--json]                 approve show <id> [--json]
  approve answer <id>                   the owner answers in a terminal (else in Nest)
  queue-report [--since 24h|T] [--until T] [--json]
                        what the queue did in a window, from its log
  autopilot [list|on P|off P]
                    per-project autopilot (off by default): serve starts the next Ready item of a
                    project with autopilot on when a background slot is free, in its own worktree
  autopilot plan P [--json]
                    read only: the item autopilot would start next for P and why each other Ready
                    item is held (dependency not on main, Gate: owner, unlanded branch, order)
  land [list|on P|off P]
                    the land stage per project (off by default). serve takes each finished
                    autopilot run through a review run, at most one repair run, a rebase and the
                    checks. A personal project then lands on main and its land hook runs. A work
                    project stops at an MR draft in the Inbox, pushed on the owner's answer in
                    Nest. A stop leaves main untouched and files a needs row with the step
  land <branch> [--project P]
                    put a branch made by hand in the stage, whatever the project's flag
  land status       the branches in the stage
  tick [--json]     finish the mission runs that ended, then start queued missions through
                    crow-runs (oldest first, while the accounts have run slots)
  hub-feed [--dry-run] [--json]
                    one pass of the hub event feed: new run, signal, stall, limit and review
                    events go to the cdx vision session as crow-core:<event> messages (serve
                    runs it after every tick; CROW_HUB_HOURS, CROW_HUB_PER_HOUR, CROW_HUB_FEED=0)
  serve             run the HTTP service: /api read routes and the Nest app, on the loopback
                    port tailscale serve proxies to (owner login or core token required) and a unix socket
  install           write and start the crow-core systemd user unit, point tailscale serve at it
  status            unit state, listen addresses and tailscale serve config
  restart [now]     restart the unit (crow core rebuilds the binary first) once the butler turn,
                    the supervisor turn and any landing end; it returns at once and core waits.
                    now restarts at once and names the work it cuts
  url               print the login link: opening it once sets the core token cookie, for
                    browsers without the tailnet login (WSL, LAN)
  mcp               MCP stdio server of the butler: core tools over the unix socket (item_176)
  contract check <file>
                    check a version file (plan|report|mockup.vN.md) or questions.json the way
                    core reads it: warnings for shapes core fixes, exit 1 when it cannot read it
  config            print the resolved paths as JSON
  version           print the core and contract versions
`

const version = "0.1.0"

func main() {
	if err := run(os.Args[1:], os.Stdin, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "crow-core:", err)
		os.Exit(1)
	}
}

func run(args []string, stdin io.Reader, stdout io.Writer) error {
	if len(args) == 0 {
		fmt.Fprint(os.Stderr, usage)
		return fmt.Errorf("missing command")
	}
	cmd, rest := args[0], args[1:]
	switch cmd {
	case "help", "-h", "--help":
		fmt.Fprint(stdout, usage)
		return nil
	case "version":
		fmt.Fprintf(stdout, "crow-core %s (contract %d, store schema %d)\n", version, contract.Version, store.SchemaVersion)
		return nil
	case "contract":
		return contractCmd(rest, stdout)
	}
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return err
	}
	if cmd == "config" {
		return printJSON(stdout, cfg)
	}
	if cmd == "mcp" {
		return mcpServe(cfg.Serve.Socket, stdin, stdout)
	}
	if cmd == "autopilot" {
		return autopilotCmd(cfg.Home, cfg.Engine, mission.Env{AsksDir: cfg.Asks, Now: time.Now}, rest, stdout)
	}
	if cmd == "queue-report" {
		return queueReportCmd(cfg, autopilotDeps(cfg.Home, cfg.Engine, mission.Env{AsksDir: cfg.Asks, Now: time.Now}, nil), rest, stdout)
	}
	if cmd == "land" {
		return landCmd(cfg.Home, registryProjects(cfg.Engine), rest, stdout)
	}
	if cmd == "hub-feed" {
		return hubFeedCmd(cfg.Home, rest, stdout)
	}
	kinds := project.KindDirs(cfg.Kinds, cfg.Overrides)
	s, err := store.Open(cfg.Store, cfg.Missions, kinds)
	if err != nil {
		return err
	}
	defer s.Close()
	env := mission.Env{
		Store: s, Kinds: kinds, KindDirs: []string{cfg.Overrides, cfg.Kinds},
		Projects: cfg.Projects, Prefs: cfg.Prefs, Now: time.Now, StopRun: stopRun(cfg.Engine),
		AsksDir: cfg.Asks, Deliver: mission.CdxSend, AfkDir: afkDir(cfg.Home),
		SignalsDir: stateDir(cfg.Home),
		ScratchDir: scratchDir(),
	}
	env.Followups, env.SettleFollowup = followups(cfg.Engine, nil)
	env.NotesDir, _ = config.NotesDir(cfg)
	switch cmd {
	case "serve", "install", "status", "restart", "url":
		return coreCmd(cmd, rest, env, cfg, stdout)
	case "mission":
		return missionCmd(env, rest, stdout)
	case "steer":
		return steerCmd(env, rest, stdout)
	case "inbox":
		return inboxCmd(env, rest, stdout)
	case "ask":
		return askCmd(env, rest, os.Getenv, stdout)
	case "approve":
		return approveCmd(env, rest, approveDeps{getenv: os.Getenv, stdin: stdin, tty: isTTY(stdin), projects: registryProjects(cfg.Engine),
			log: filepath.Join(filepath.Dir(env.Store.Root()), api.ActionLogName), every: 2 * time.Second}, stdout)
	case "tick":
		return tickCmd(env, cfg.Engine, rest, stdout)
	case "append":
		return appendEvent(s, stdin, stdout)
	case "sync":
		var n int
		if len(rest) == 1 {
			n, err = s.Sync(rest[0])
		} else {
			n, err = s.SyncAll()
		}
		if err == nil {
			fmt.Fprintf(stdout, "applied %d events\n", n)
		}
		return err
	case "rebuild":
		n, err := s.Rebuild()
		if err == nil {
			fmt.Fprintf(stdout, "replayed %d events\n", n)
		}
		return err
	case "dump":
		d, err := s.Dump()
		if err != nil {
			return err
		}
		return printJSON(stdout, d)
	}
	return fmt.Errorf("unknown command %q", cmd)
}

func appendEvent(s *store.Store, stdin io.Reader, stdout io.Writer) error {
	line, err := bufio.NewReader(stdin).ReadBytes('\n')
	if err != nil && err != io.EOF {
		return err
	}
	var e contract.Event
	if err := contract.Decode(line, &e); err != nil {
		return fmt.Errorf("event: %w", err)
	}
	if e.TS == "" {
		e.TS = time.Now().Format(time.RFC3339)
	}
	_, err = s.Append(e)
	return err
}

func printJSON(w io.Writer, v any) error {
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	return enc.Encode(v)
}

// afkDir is the AFK state dir under CROW_HOME (item_353); empty without a home.
// scratchDir is where Claude Code keeps session scratchpads: <tmp>/claude-<uid>.
func scratchDir() string {
	return filepath.Join(os.TempDir(), fmt.Sprintf("claude-%d", os.Getuid()))
}

// stateDir is local/state under CROW_HOME, where crow-runs stores run signals (item_336).
func stateDir(home string) string {
	if home == "" {
		return ""
	}
	return filepath.Join(home, "local", "state")
}

func afkDir(home string) string {
	if home == "" {
		return ""
	}
	return filepath.Join(home, "local", "state", "afk")
}
