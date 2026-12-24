package main

import (
	"bytes"
	"context"
	"crow-core/internal/hubfeed"
	"crow-core/internal/land"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"os/user"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"crow-core/internal/api"
	"crow-core/internal/autopilot"
	"crow-core/internal/config"
	"crow-core/internal/mission"
	"crow-core/internal/push"
)

// pushSender opens the phone notice sender under <state>/push, or nil when push is off
// or the keys cannot be read.
func pushSender(cfg config.Config, stateDir string) *push.Sender {
	if cfg.Push.Off {
		return nil
	}
	ps, err := push.Open(filepath.Join(stateDir, "push"), push.Config{NtfyServer: cfg.Push.NtfyServer, NtfyTopic: cfg.Push.NtfyTopic,
		NtfyToken: cfg.Push.NtfyToken, Contact: cfg.Push.Contact, NestURL: cfg.Push.NestURL})
	if err != nil {
		log.Printf("push off: %v", err)
		return nil
	}
	ps.Logf = log.Printf
	return ps
}

// unitName is the systemd user unit `crow core install` writes.
const unitName = "crow-core.service"

// serve runs the HTTP service until SIGINT or SIGTERM: the TCP listener tailscale
// serve proxies to, and the unix socket for local clients.
func serve(env mission.Env, cfg config.Config, stdout io.Writer) error {
	owner := ownerLogin(cfg.Serve.Owner)
	stateDir := filepath.Dir(env.Store.Root())
	bm, err := butlerManager(cfg, filepath.Join(stateDir, api.ActionLogName))
	if err != nil {
		log.Printf("butler disabled: %v", err)
	} else {
		defer bm.Close()
		if err := bm.Resume(); err != nil { // the owner messages unread at the last stop
			log.Printf("butler unread messages: %v", err)
		}
	}
	token, err := api.EnsureToken(stateDir)
	if err != nil {
		return fmt.Errorf("core token: %w", err)
	}
	mods := api.LoadModules(cfg.Home, cfg.Engine)
	ps := pushSender(cfg, stateDir)
	bg, stopBg := context.WithCancel(context.Background())
	defer stopBg()
	// The supervisor agent (item_412): on in work hours, or while the owner uses Nest.
	// Each start wakes a feed pass so the waiting events reach it at once (item_413).
	started := make(chan struct{}, 1)
	ctl, sm := startSupervisor(bg, cfg, func() {
		select {
		case started <- struct{}{}:
		default:
		}
	})
	var ownerTouch func(time.Time)
	var supFailure func() string
	if ctl != nil {
		ownerTouch, supFailure = ctl.Touch, ctl.Failure
		defer sm.Close()
	}
	rs := newRestarter(bm, sm, ctl)
	nest, supTouch := autopilot.NewStore(cfg.Home), ownerTouch
	ownerTouch = func(at time.Time) {
		if supTouch != nil {
			supTouch(at)
		}
		if err := nest.Touch(at); err != nil { // live items start while the owner is here (item_524)
			log.Printf("owner seen: %v", err)
		}
	}
	var srv *api.Server
	if env.Followups != nil {
		env.Followups, env.SettleFollowup = followups(cfg.Engine, func() bool { return srv != nil && !srv.Active() })
	}
	srv = api.New(api.Options{
		Restart:    rs,
		OwnerTouch: ownerTouch,
		Butler:     bm,
		Supervisor: sm, // nil when the supervisor is off
		Env:        env,
		Owner:      owner,
		Nest:       cfg.Serve.Nest,
		Sources:    append(sources(cfg), brickSources(cfg)...),
		Costs:      scriptFetch(cfg.Engine, costAudit),
		MaxRuns:    runSlots(cfg.Engine, time.Now),
		OnBattery:  onBattery("/sys/class/power_supply", time.Now),
		Push:       ps,
		Modules:    mods,
		Home:       cfg.Home,
		Engine:     cfg.Engine,
		Token:      func() string { return token },
		Script:     scriptRunner(cfg.Engine),
		ActionLog:  filepath.Join(stateDir, api.ActionLogName),
		StateDir:   stateDir,
		Rituals:    config.NotePath(cfg, "rituals"),
		Logf:       log.Printf,
		Alive:      api.PidAlive,
		SessionFile: func(pid string) (string, string, bool) {
			return sessionFile(cdxProfiles(os.Getenv), "/proc", pid, api.PidAlive)
		},
		NestBuild: []string{filepath.Join(cfg.Engine, "bin", "crow"), "nest", "build"},

		SupervisorFailure: supFailure, // why the supervisor is down (item_416)
	})
	if bm != nil {
		bm.SetLive(srv.ButlerState) // each owner message carries it (item_540)
	}
	tcp, err := net.Listen("tcp", cfg.Serve.Listen)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(cfg.Serve.Socket), 0o700); err != nil {
		return err
	}
	if err := os.Remove(cfg.Serve.Socket); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	old := syscall.Umask(0o177)
	sock, err := net.Listen("unix", cfg.Serve.Socket)
	syscall.Umask(old)
	if err != nil {
		tcp.Close()
		return err
	}
	if err := os.Chmod(cfg.Serve.Socket, 0o600); err != nil {
		return err
	}
	servers := []*http.Server{
		{Handler: srv.Handler(false), ReadHeaderTimeout: 10 * time.Second},
		{Handler: srv.Handler(true), ReadHeaderTimeout: 10 * time.Second},
	}
	for _, hs := range servers {
		hs.RegisterOnShutdown(srv.CloseStreams) // open event streams do not hold the shutdown
	}
	fmt.Fprintf(stdout, "crow-core serve: http://%s (owner %s, or the `crow core url` link), unix %s, nest %s\n",
		tcp.Addr(), orNone(owner()), cfg.Serve.Socket, orNone(cfg.Serve.Nest))
	go srv.Run(bg)
	// Butler announces the supervisor's asks once; the supervisor watches runs (item_415).
	go srv.AnnounceAsks(bg, 20*time.Second)
	// Phone notices for what needs the owner (item_178): a 5 s pass keeps AC1 under 15 s.
	go srv.PushOwner(bg, 5*time.Second)
	var feed func() error // the hub event feed after every tick (item_337)
	if hf, err := newHubFeed(cfg.Home, os.Getenv); err != nil {
		log.Printf("hub feed off: %v", err)
	} else if !hubFeedOff(os.Getenv) {
		if ctl != nil {
			hf.Agent = ctl // the supervisor takes each event; vision only while it is down
		}
		if bm != nil {
			hf.Notify = func(e hubfeed.Event) { // the owner sees each child report as one Butler line
				if err := bm.Note(api.ButlerConv, reportLine(e)); err != nil {
					log.Printf("butler report note: %v", err)
				}
			}
		}
		feed = func() error { _, err := hf.Pass(); return err }
		go func() {
			for {
				select {
				case <-bg.Done():
					return
				case <-started:
					if err := feed(); err != nil {
						log.Printf("hub feed: %v", err)
					}
				}
			}
		}()
	}
	var note func(string) error // a Butler line in Nest
	if bm != nil {
		note = func(text string) error { return bm.Note(api.ButlerConv, text) }
	}
	away := newAwayRun(cfg.Home, cfg.Engine, nil, srv.RecentRuns)
	if bm != nil {
		away.say = bm.Say
	}
	loops := newLoopWatchRun(cfg.Home, srv.SessionName, loopNotice(note, log.Printf), log.Printf)
	watch := newProgressRun(cfg.Home, env, srv.DispatchRows, ownerNotice(note, log.Printf), log.Printf)
	kinds := newKindWatchRun(cfg.Home, env, srv.KindCard, log.Printf)
	startTicker(bg, srv, env, cfg, feed, note, loops, watch, kinds, away)
	errc := make(chan error, 2)
	for i, l := range []net.Listener{tcp, sock} {
		go func(s *http.Server, l net.Listener) { errc <- s.Serve(l) }(servers[i], l)
	}
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	select {
	case <-sig:
	case err = <-errc:
	}
	rs.Stop()
	// A stop lets the supervisor finish its turn (AC5); the unit's TimeoutStopSec covers it. A restart
	// core fired itself has waited already, or the owner asked for it now (item_542).
	if ctl != nil && !rs.fired.Load() && !ctl.Drain(context.Background(), supervisorDrain, time.Second) {
		log.Printf("supervisor still busy after %s: stopping anyway", supervisorDrain)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	for _, s := range servers {
		_ = s.Shutdown(ctx)
	}
	os.Remove(cfg.Serve.Socket)
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}

// startTicker runs the mission tick every CROW_TICK_INTERVAL (default 2 min, 0 off)
// until ctx ends. A pass that started or finished runs refreshes the dispatch section.
// Every pass then appends live lane state changes to the ops state log.
func startTicker(ctx context.Context, srv *api.Server, env mission.Env, cfg config.Config, feed func() error, note func(string) error, loops *loopWatchRun, watch *progressRun, kinds *kindWatchRun, away *awayRun) {
	home, engine := cfg.Home, cfg.Engine
	every, err := tickInterval(os.Getenv)
	if err != nil {
		log.Printf("tick: %v; using %s", err, every)
	}
	if every == 0 {
		log.Printf("tick off (CROW_TICK_INTERVAL=0)")
		return
	}
	if engine == "" {
		log.Printf("tick off: no engine checkout (CROW_ENGINE) to find crow-runs")
		return
	}
	drain := newLaunchDrain(engine)
	resume := newLimitResume(engine)
	pilot := newAutopilotRun(home, engine, env, srv.DispatchSlots, log.Printf)
	ld := landDeps(engine, srv.RecentRuns, srv.RegistryProjects)
	ld.Stage = stageDeps(home, engine, env, srv.DispatchSlots)
	lands := newLandRun(home, finishedItems(autopilot.NewStore(home), ld), log.Printf)
	tap := ld
	tap.Finished = srv.FinishedRuns       // the owner's tap checks its run live
	srv.SetLand(land.NewStore(home), tap) // Land on main from Desk (item_499)
	lands.taps = srv.DrainTaps
	lands.after = away.outcome
	planned := newQueueRun(home, engine, log.Printf)
	asks := newAskCompactRun(cfg.AskCompact, srv.CompactAsks, log.Printf)
	runAsks := &runAskRun{locked: srv.Locked, launch: launchAskRun(engine), record: recordAskAnswer(srv.RegistryProjects, srv.RecentRuns),
		runs: srv.RecentRuns, logf: log.Printf}
	qlog := newQueueLogRun(cfg, srv.DispatchRows, autopilotDeps(home, engine, env, srv.DispatchSlots), note, log.Printf)
	flow := &startFlow{steps: []func() <-chan struct{}{ // in this order, so a manual entry takes a free place before an auto one (item_525)
		planned.kick, // due queue entries start (item_454)
		drain.kick,   // queued launches start once their account has room (item_413)
		pilot.kick,   // autopilot fills free slots from Ready items (item_445)
		qlog.kick,    // each decision gets its log row, and a due report goes out (item_532)
	}}
	events := newKickWatch(home, env, srv.RegistryProjects, srv.AccountResets, onKick(flow.kick, lands.kick, func() { resume.kick() }, log.Printf))
	gate := newTickGate(home, env, srv, cfg.AskCompact)
	t := &ticker{
		quiet:   gate.quiet,
		env:     env,
		runner:  crowRuns{bin: filepath.Join(engine, "bin", "crow-runs")},
		maxRuns: runSlots(engine, time.Now),
		locked:  srv.Locked,
		after:   func(mission.TickReport) { go srv.Refresh("dispatch") },
		observe: srv.ObserveOps,
		feed:    feed,
		settle: func() {
			go srv.Refresh("children") // a finished child shows done within one tick (item_411)
			resume.kick()              // limit-cut children resume once their window reset (item_414)
			away.kick()                // failures reach the butler while the owner is away (runbooks/away-mode.md)
			lands.kick()               // finished autopilot runs go through review to main where landing is on (item_275, item_529)
			flow.kick()
			runAsks.kick() // the question of an ended run becomes an ask, its answer a record or one fresh run (item_553)
			asks.kick()    // long waits on an ask compact before the cache cools (item_470)
			watch.kick()   // a held session, a stalled run, a build without commits (item_531)
			kinds.kick()   // a kind of work under its thresholds gets one Inbox note a week (item_496)
		},
		always: func() { loops.kick() }, // a session that summarises in a loop raises one notice (item_506)
		logf:   log.Printf,
	}
	srv.SetKick(func() { go t.kick(ctx) })
	log.Printf("tick every %s, first in %s", every, min(firstTickDelay, every))
	go t.loop(ctx, firstTickDelay, every)
	go events.loop(ctx)
}

func orNone(s string) string {
	if s == "" {
		return "(none)"
	}
	return s
}

// ownerLogin returns the configured login, or the login tailscale reports for this
// node. It asks tailscale again at most once a minute while it has none.
func ownerLogin(configured string) func() string {
	if configured != "" {
		return func() string { return configured }
	}
	var mu sync.Mutex
	var login string
	var tried time.Time
	return func() string {
		mu.Lock()
		defer mu.Unlock()
		if login == "" && time.Since(tried) > time.Minute {
			tried = time.Now()
			l, err := tailscaleLogin()
			if err != nil {
				log.Printf("owner login: %v", err)
			}
			login = l
		}
		return login
	}
}

func tailscaleLogin() (string, error) {
	out, err := exec.Command("tailscale", "status", "--json").Output()
	if err != nil {
		return "", fmt.Errorf("tailscale status: %w", err)
	}
	var st struct {
		Self struct{ UserID int64 }
		User map[string]struct{ LoginName string }
	}
	if err := json.Unmarshal(out, &st); err != nil {
		return "", err
	}
	u := st.User[strconv.FormatInt(st.Self.UserID, 10)]
	if u.LoginName == "" {
		return "", errors.New("tailscale status names no login for this node")
	}
	return u.LoginName, nil
}

// script is one section read from a bin/ script: its JSON is the section data, unchanged.
type script struct {
	name    string
	timeout time.Duration // deck's timeout for the same script
	env     []string
	args    []string
}

// scripts are the deck sources core serves (item_169), in response order after the store.
var scripts = []script{
	{"sessions", 20 * time.Second, nil, []string{"crow-sessions", "list", "--json"}},
	{"dispatch", 20 * time.Second, nil, []string{"crow-runs", "json"}},
	{api.PromptsSection, 5 * time.Second, nil, []string{"crow-prompt", "json"}},
	{"usage", 30 * time.Second, []string{"CROW_TITLES_PER_DAY=0"}, []string{"crow-usage", "--json"}},
	{"today", 60 * time.Second, nil, []string{"crow-today", "json"}},
	{"mrs", 90 * time.Second, nil, []string{"crow-mrs", "json"}},
	{"checks", 30 * time.Second, nil, []string{"crow-checks", "json"}},
	{"projects", 30 * time.Second, nil, []string{"crow-registry", "json"}},
	{"portfolio", 30 * time.Second, nil, []string{"crow-portfolio", "json"}},
	{"accounts", 10 * time.Second, nil, []string{"crow-accounts", "json"}},
	{"plan", 30 * time.Second, nil, []string{"crow-accounts", "plan"}},
	{"ready", 30 * time.Second, nil, []string{"crow-ready", "json"}},
	{"children", 20 * time.Second, nil, []string{"crow-children", "json"}},
}

// costAudit feeds GET /api/usage: 35 days cover the M period.
var costAudit = script{"usage-cost", 120 * time.Second, nil, []string{"crow-cost-audit", "--json", "--days", "35"}}

// sources builds every external section with its configured TTL.
func sources(cfg config.Config) []api.Source {
	var out []api.Source
	watch := scriptWatch(cfg.Home, os.Getenv)
	for _, sc := range scripts {
		out = append(out, api.Source{Name: sc.name, TTL: cfg.Serve.TTL[sc.name], Fetch: scriptFetch(cfg.Engine, sc), Watch: watch[sc.name], Gap: watchGap[sc.name]})
	}
	return append(out,
		api.Source{Name: "jobs", TTL: cfg.Serve.TTL["jobs"], Fetch: jobsFetch},
		api.Source{Name: api.ReportsSection, TTL: cfg.Serve.TTL[api.ReportsSection], Fetch: reportsFetch(cfg)},
	)
}

// watchGap spaces the runs that a busy watched file starts (item_375).
var watchGap = map[string]time.Duration{
	"dispatch": 10 * time.Second, "sessions": 10 * time.Second, "children": 10 * time.Second,
	"projects": 10 * time.Second, api.PromptsSection: 5 * time.Second,
}

// scriptWatch lists the files whose change refreshes a script section at once while Nest
// listens (item_378): the runs ledger and the cdx agent states feed runs and live sessions.
func scriptWatch(home string, getenv func(string) string) map[string][]string {
	profs := filepath.Clean(cdxProfiles(getenv))
	agents := filepath.Join(filepath.Dir(profs), "state", "agents")
	ledger := filepath.Join(home, "local", "state", api.RunsLedger)
	// Prompts move with the hook's prompt files and Claude's status files (item_332).
	prompts := []string{filepath.Join(home, "local", "state", "prompts"), filepath.Join(getenv("HOME"), ".claude", "sessions")}
	profiles, _ := filepath.Glob(filepath.Join(profs, "*", "claude-home", ".claude", "sessions"))
	prompts = append(prompts, profiles...)
	st := filepath.Join(home, "local", "state")
	return map[string][]string{
		api.PromptsSection: prompts,
		"projects":         {filepath.Join(home, "local", "projects.yaml")},
		"dispatch": {ledger, agents, land.NewStore(home).Log,
			filepath.Join(st, "runs-stopped.json"), filepath.Join(st, "runs-dismissed.json")},
		"sessions": {agents},
		"children": {ledger, agents},
	}
}

// reportsFetch reads the settled AFK reports and the ritual notes (item_258).
func reportsFetch(cfg config.Config) api.Fetch {
	return func() (any, error) {
		_, vault := config.NotesDir(cfg)
		return api.BuildReports(api.ReportDirs{
			AFK:     filepath.Join(cfg.Home, "local", "state", "afk"),
			Rollups: config.NotePath(cfg, "rollups"),
			Retros:  config.NotePath(cfg, "retros"),
			Rituals: config.NotePath(cfg, "rituals"),
			Queue:   config.NotePath(cfg, "queue"),
			Vault:   vault,
		})
	}
}

// brickSources serves the Nest sections user bricks declare with `run` (item_237): the
// script lives in the brick's bin/. A name already served is skipped. A brick added
// later needs a core restart; switching one on or off does not.
func brickSources(cfg config.Config) []api.Source {
	bricks, _, err := config.Bricks(cfg.Home, cfg.Engine)
	if err != nil {
		log.Printf("brick sections: %v", err)
		return nil
	}
	taken := map[string]bool{"jobs": true, api.ReportsSection: true}
	for _, sc := range scripts {
		taken[sc.name] = true
	}
	var out []api.Source
	for _, b := range bricks {
		if !b.User {
			continue
		}
		for _, sec := range b.Nest.Sections {
			name := api.SectionOf(sec)
			if len(sec.Run) == 0 || taken[name] {
				if len(sec.Run) > 0 {
					log.Printf("brick %s: section %q already served, skipped", b.Name, name)
				}
				continue
			}
			if strings.ContainsAny(sec.Run[0], "/\\") || strings.HasPrefix(sec.Run[0], ".") {
				log.Printf("brick %s: section %q: run must name a bin/ script, skipped", b.Name, name)
				continue
			}
			taken[name] = true
			ttl, _ := time.ParseDuration(sec.TTL)
			if t := cfg.Serve.TTL[name]; t > 0 {
				ttl = t
			}
			sc := script{name: name, timeout: 60 * time.Second, args: sec.Run}
			out = append(out, api.Source{Name: name, TTL: ttl, Fetch: scriptFetch(b.Dir, sc)})
		}
	}
	return out
}

// scriptFetch runs a bin/ script and parses its stdout. The error carries the end of
// stderr, which the section shows while stale.
func scriptFetch(engine string, sc script) api.Fetch {
	return func() (any, error) {
		if engine == "" {
			return nil, errors.New("CROW_ENGINE is not set")
		}
		ctx, cancel := context.WithTimeout(context.Background(), sc.timeout)
		defer cancel()
		cmd := exec.CommandContext(ctx, filepath.Join(engine, "bin", sc.args[0]), sc.args[1:]...)
		cmd.Env = append(os.Environ(), sc.env...)
		// A time-out ends the script's children too: they would go on loading the machine.
		cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
		cmd.Cancel = func() error { return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL) }
		cmd.WaitDelay = 2 * time.Second
		out, err := cmd.Output()
		if err != nil {
			if ctx.Err() != nil {
				return nil, fmt.Errorf("%s: timed out after %s", sc.args[0], sc.timeout)
			}
			msg := ""
			var ee *exec.ExitError
			if errors.As(err, &ee) {
				msg = stderrTail(ee.Stderr)
			}
			if msg != "" {
				return nil, fmt.Errorf("%s: %w: %s", sc.args[0], err, msg)
			}
			return nil, fmt.Errorf("%s: %w", sc.args[0], err)
		}
		var v any
		if err := json.Unmarshal(out, &v); err != nil {
			return nil, fmt.Errorf("%s: %w", sc.args[0], err)
		}
		return v, nil
	}
}

// scriptRunner runs the live actions' bin/ scripts (item_170). Nil without an engine.
func scriptRunner(engine string) api.Script {
	if engine == "" {
		return nil
	}
	return func(env []string, name string, args ...string) ([]byte, error) {
		ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
		defer cancel()
		cmd := exec.CommandContext(ctx, filepath.Join(engine, "bin", name), args...)
		cmd.Env = append(os.Environ(), env...)
		out, err := cmd.Output()
		if err == nil {
			return out, nil
		}
		if ctx.Err() != nil {
			return out, fmt.Errorf("%s: timed out", name)
		}
		var ee *exec.ExitError
		if errors.As(err, &ee) {
			if msg := stderrTail(ee.Stderr); msg != "" {
				return out, fmt.Errorf("%s: %w: %s", name, err, msg)
			}
		}
		return out, fmt.Errorf("%s: %w", name, err)
	}
}

// stderrTail is the last line of stderr, cut to 300 bytes.
func stderrTail(b []byte) string {
	l := string(lastLine(b))
	if len(l) > 300 {
		l = l[:300]
	}
	return l
}

func jobsFetch() (any, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "systemctl", "--user", "list-timers", "--all", "-o", "json").Output()
	if err != nil {
		return nil, fmt.Errorf("systemctl list-timers: %w", err)
	}
	jobs, err := api.ParseTimers(out)
	if err != nil {
		return nil, err
	}
	if files, err := exec.CommandContext(ctx, "systemctl", "--user", "list-unit-files", "crow-*.timer", "-o", "json").Output(); err == nil {
		jobs = api.AddPaused(jobs, files)
	}
	args := []string{"--user", "show", "-p", "Id,Description"}
	for _, j := range jobs {
		args = append(args, j.Activates)
	}
	if len(jobs) > 0 {
		if show, err := exec.CommandContext(ctx, "systemctl", args...).Output(); err == nil {
			jobs = api.AddDescriptions(jobs, show)
		}
	}
	return jobs, nil
}

// unitFile is the systemd user unit that runs this binary as the service.
func unitFile(bin string, cfg config.Config, home string) string {
	return fmt.Sprintf(`[Unit]
Description=crow core service (state API and Nest over the tailnet)
After=network-online.target

[Service]
ExecStart=%s serve
Environment=CROW_HOME=%s
Environment=CROW_ENGINE=%s
Environment=PATH=%s/.local/bin:/usr/local/bin:/usr/bin:/bin
Restart=on-failure
RestartSec=5
# A stop waits for the supervisor's turn (item_412): SIGTERM reaches the core only, which drains first.
KillMode=mixed
TimeoutStopSec=%s

[Install]
WantedBy=default.target
`, bin, cfg.Home, cfg.Engine, home, fmt.Sprint(int((supervisorDrain + time.Minute).Seconds())))
}

// realHome is the passwd home: cdx sandboxes HOME, systemd reads the real one.
func realHome() (string, error) {
	u, err := user.Current()
	if err != nil {
		return "", err
	}
	return u.HomeDir, nil
}

func systemctl(stdout io.Writer, args ...string) error {
	cmd := exec.Command("systemctl", append([]string{"--user"}, args...)...)
	cmd.Stdout, cmd.Stderr = stdout, os.Stderr
	return cmd.Run()
}

// install writes the unit, starts it and points tailscale serve at the listener.
func install(cfg config.Config, stdout io.Writer) error {
	if cfg.Engine == "" {
		return errors.New("CROW_ENGINE is not set (run through `crow core install`)")
	}
	home, err := realHome()
	if err != nil {
		return err
	}
	bin, err := os.Executable()
	if err != nil {
		return err
	}
	dir := filepath.Join(home, ".config", "systemd", "user")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	p := filepath.Join(dir, unitName)
	if err := os.WriteFile(p, []byte(unitFile(bin, cfg, home)), 0o644); err != nil {
		return err
	}
	fmt.Fprintln(stdout, "wrote", p)
	if err := systemctl(stdout, "daemon-reload"); err != nil {
		return err
	}
	if err := systemctl(stdout, "enable", "--now", unitName); err != nil {
		return err
	}
	if err := installRestart(restartCore(cfg, false, stdout), stdout); err != nil {
		return err
	}
	_, port, err := net.SplitHostPort(cfg.Serve.Listen)
	if err != nil {
		return err
	}
	cmd := exec.Command("tailscale", "serve", "--bg", "--https=443", "http://127.0.0.1:"+port)
	cmd.Stdout, cmd.Stderr = stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		fmt.Fprintf(stdout, "tailscale serve failed (%v): run `tailscale set --operator=$USER` once, then install again\n", err)
	}
	if u, err := user.Current(); err == nil {
		out, _ := exec.Command("loginctl", "show-user", u.Username, "-p", "Linger", "--value").Output()
		if strings.TrimSpace(string(out)) != "yes" {
			fmt.Fprintf(stdout, "linger is off: the service stops at logout. Run `loginctl enable-linger %s` to keep it up.\n", u.Username)
		}
	}
	return status(cfg, stdout)
}

// status prints the unit state, the listen addresses and the tailscale serve config.
func status(cfg config.Config, stdout io.Writer) error {
	out, _ := exec.Command("systemctl", "--user", "show", unitName, "-p", "ActiveState,SubState,MainPID,UnitFileState").Output()
	fmt.Fprintf(stdout, "unit %s\n", unitName)
	for _, l := range strings.Split(strings.TrimSpace(string(out)), "\n") {
		fmt.Fprintln(stdout, "  "+l)
	}
	restartStatus(newCoreClient(cfg.Serve.Socket).http, stdout)
	fmt.Fprintf(stdout, "listen  http://%s (tailnet owner login or core token; `crow core url`)\n", cfg.Serve.Listen)
	fmt.Fprintf(stdout, "socket  %s\n", cfg.Serve.Socket)
	fmt.Fprintf(stdout, "nest    %s\n", orNone(cfg.Serve.Nest))
	ts, err := exec.Command("tailscale", "serve", "status").CombinedOutput()
	if err != nil {
		fmt.Fprintf(stdout, "tailnet tailscale serve status failed: %v\n", err)
		return nil
	}
	fmt.Fprintln(stdout, "tailnet")
	for _, l := range strings.Split(strings.TrimSpace(string(bytes.TrimSpace(ts))), "\n") {
		if strings.TrimSpace(l) != "" {
			fmt.Fprintln(stdout, "  "+l)
		}
	}
	return nil
}

func coreCmd(cmd string, args []string, env mission.Env, cfg config.Config, stdout io.Writer) error {
	switch cmd {
	case "serve":
		return serve(env, cfg, stdout)
	case "install":
		return install(cfg, stdout)
	case "status":
		return status(cfg, stdout)
	case "restart":
		now := len(args) == 1 && (args[0] == "now" || args[0] == "--now")
		if len(args) > 0 && !now {
			return errors.New("usage: crow core restart [now]")
		}
		if err := restartCore(cfg, now, stdout); err != nil {
			return err
		}
		return status(cfg, stdout)
	case "url":
		return coreURL(env, cfg, stdout)
	}
	return fmt.Errorf("unknown command %q", cmd)
}

// coreURL prints the link that logs a browser in with the core token (item_237).
// Opening it once sets the cookie; the link works until the token file is removed.
func coreURL(env mission.Env, cfg config.Config, stdout io.Writer) error {
	token, err := api.EnsureToken(filepath.Dir(env.Store.Root()))
	if err != nil {
		return err
	}
	host := cfg.Serve.Listen
	if h, p, err := net.SplitHostPort(host); err == nil && (h == "" || h == "0.0.0.0" || h == "::") {
		host = net.JoinHostPort("127.0.0.1", p)
	}
	fmt.Fprintf(stdout, "http://%s/?token=%s\n", host, token)
	return nil
}
