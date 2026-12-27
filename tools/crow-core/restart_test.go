package main

import (
	"bytes"
	"context"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"crow-core/internal/api"
	"crow-core/internal/butler"
	"crow-core/internal/land"
)

// turnFake is a claude whose turn ends once the file in argv exists.
const turnFake = `
import json, os, sys, threading, time
def orphan():  # a fake outlives its test otherwise, and holds the temp folder
    me = os.getppid()
    while os.getppid() == me and os.path.exists(sys.argv[0]): time.sleep(.2)
    os._exit(0)
threading.Thread(target=orphan, daemon=True).start()
for l in sys.stdin:
    if json.loads(l).get('type') != 'user': continue
    print(json.dumps({'type': 'system', 'subtype': 'init', 'session_id': 'S'}), flush=True)
    while not os.path.exists(sys.argv[1]): time.sleep(.01)
    print(json.dumps({'type': 'assistant', 'message': {'content': [{'type': 'text', 'text': 'done'}]}}), flush=True)
    print(json.dumps({'type': 'result', 'subtype': 'success', 'session_id': 'S'}), flush=True)
`

// restartFix is a restarter over a real butler manager; fired counts the restarts.
func restartFix(t *testing.T) (r *restarter, end func(), fired *atomic.Int32) {
	t.Helper()
	dir := t.TempDir()
	script, done := filepath.Join(dir, "claude.py"), filepath.Join(dir, "done")
	if err := os.WriteFile(script, []byte(turnFake), 0o600); err != nil {
		t.Fatal(err)
	}
	m := butler.New(butler.Options{Name: "butler", Dir: filepath.Join(dir, "convs"),
		Pick:   func() (string, error) { return "a1", nil },
		Launch: func(string, string) (*exec.Cmd, error) { return exec.Command("python3", script, done), nil }})
	fired = &atomic.Int32{}
	r = newRestarter(m, nil, nil)
	r.own, r.poll = func() error { return nil }, 5*time.Millisecond
	r.fire = func() error { fired.Add(1); return nil }
	t.Cleanup(func() { m.Close(); land.Hold(false); launching.hold(false) })
	return r, func() { _ = os.WriteFile(done, nil, 0o600) }, fired
}

func eventually(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for range 1000 {
		if ok() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal(what)
}

// AC1: the restart asked during a landing comes after it, and no new landing starts meanwhile.
func TestRestartWaitsForTheLanding(t *testing.T) {
	r, _, fired := restartFix(t)
	if !land.TryStart("demo", "c0de0001") {
		t.Fatal("not started")
	}
	work, waiting, err := r.Ask(false)
	if err != nil || !waiting || !slices.Equal(work, []string{"landing of run c0de0001 (demo)"}) {
		t.Fatalf("%q %v", work, err)
	}
	if land.TryStart("other", "c0de0002") {
		t.Fatal("a landing started while the restart waits")
	}
	time.Sleep(50 * time.Millisecond)
	if fired.Load() != 0 {
		t.Fatal("restarted during the landing")
	}
	land.Finish("demo")
	eventually(t, "no restart after the landing", func() bool { return fired.Load() == 1 })
}

// AC2: the ask returns during the butler's own turn, and the restart comes after that turn.
func TestRestartWaitsForTheButlerTurn(t *testing.T) {
	r, end, fired := restartFix(t)
	if _, err := r.butler.Say("main", "restart core", "nest", ""); err != nil {
		t.Fatal(err)
	}
	for range 2 { // a second ask joins the first
		work, waiting, err := r.Ask(false)
		if err != nil || !waiting || !slices.Equal(work, []string{`butler turn on "restart core"`}) {
			t.Fatalf("%q %v", work, err)
		}
	}
	time.Sleep(50 * time.Millisecond)
	if fired.Load() != 0 {
		t.Fatal("restarted during the turn")
	}
	end()
	eventually(t, "no restart after the turn", func() bool { return fired.Load() == 1 })
	v, err := r.butler.Get("main", 0)
	if err != nil || v.Messages[len(v.Messages)-1].Text != "done" {
		t.Fatalf("the turn's reply is kept: %+v %v", v.Messages, err)
	}
	time.Sleep(50 * time.Millisecond)
	if n := fired.Load(); n != 1 {
		t.Fatalf("restarted %d times", n)
	}
}

// AC3: restart now does not wait, and names the turn and the landing. It also ends a waiting ask.
func TestRestartNowNamesWhatItCuts(t *testing.T) {
	r, end, fired := restartFix(t)
	defer end()
	if _, err := r.butler.Say("main", "long job", "nest", ""); err != nil {
		t.Fatal(err)
	}
	land.TryStart("demo", "c0de0001")
	defer land.Finish("demo")
	if _, _, err := r.Ask(false); err != nil {
		t.Fatal(err)
	}
	work, waiting, err := r.Ask(true)
	if err != nil || waiting || !slices.Equal(work, []string{`butler turn on "long job"`, "landing of run c0de0001 (demo)"}) {
		t.Fatalf("%q %v", work, err)
	}
	time.Sleep(50 * time.Millisecond)
	if fired.Load() != 1 {
		t.Fatalf("restarted %d times", fired.Load())
	}
}

func TestFailedRestartLetsWorkGoOn(t *testing.T) {
	r, end, _ := restartFix(t)
	end()
	r.fire = func() error { return errors.New("no systemd") }
	if _, _, err := r.Ask(false); err == nil {
		t.Fatal("no error")
	}
	if land.Held() || r.fired.Load() {
		t.Fatal("still held")
	}
	if _, err := r.butler.Say("main", "hello", "nest", ""); err != nil {
		t.Fatal(err)
	}
	eventually(t, "the butler does not answer", func() bool {
		v, _ := r.butler.Get("main", 0)
		return !v.Busy && len(v.Messages) == 2
	})
}

// A `restart now` that fails ends the wait it was asked in: nothing restarts later by surprise, and
// the next ask restarts once.
func TestFailedRestartNowEndsTheWait(t *testing.T) {
	r, end, fired := restartFix(t)
	if _, err := r.butler.Say("main", "long job", "nest", ""); err != nil {
		t.Fatal(err)
	}
	if _, _, err := r.Ask(false); err != nil {
		t.Fatal(err)
	}
	works := r.fire
	r.fire = func() error { return errors.New("no systemd") }
	if _, _, err := r.Ask(true); err == nil || land.Held() {
		t.Fatalf("%v, held %v", err, land.Held())
	}
	r.mu.Lock()
	r.fire = works
	r.mu.Unlock()
	end()
	eventually(t, "the turn does not end", func() bool { return len(r.Work()) == 0 })
	time.Sleep(50 * time.Millisecond)
	if n := fired.Load(); n != 0 {
		t.Fatalf("the ended wait restarted core %d times", n)
	}
	if _, waiting, err := r.Ask(false); err != nil || waiting || fired.Load() != 1 {
		t.Fatalf("waiting %v, fired %d, %v", waiting, fired.Load(), err)
	}
}

// Work that ended between the look and the holds still gives an explicit answer.
func TestRestartReplySaysItWaits(t *testing.T) {
	h := api.New(api.Options{Restart: waitingNoWork{}}).Handler(true)
	out, _, err := restartCLI(t, h, false)
	if err != nil || strings.Contains(out, "core restarted") || !strings.Contains(out, "restarts by itself") {
		t.Fatalf("%q %v", out, err)
	}
}

type waitingNoWork struct{}

func (waitingNoWork) Ask(bool) ([]string, bool, error) { return nil, true, nil }
func (waitingNoWork) Work() []string                   { return nil }
func (waitingNoWork) Status() (bool, string)           { return true, "" }

// A turn or a background command that never ends does not keep landings out for ever.
func TestRestartGivesUpAtTheDeadline(t *testing.T) {
	r, end, fired := restartFix(t)
	defer end()
	core := api.New(api.Options{Restart: r}).Handler(true)
	status := func() string {
		s := httptest.NewServer(core)
		defer s.Close()
		var b bytes.Buffer
		h := s.Client()
		h.Transport = &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return (&net.Dialer{}).DialContext(ctx, "tcp", s.Listener.Addr().String())
		}}
		restartStatus(h, &b)
		return b.String()
	}
	if s := status(); s != "" {
		t.Fatalf("nothing asked: %q", s)
	}
	if _, err := r.butler.Say("main", "endless job", "nest", ""); err != nil {
		t.Fatal(err)
	}
	r.max = 200 * time.Millisecond
	if _, waiting, err := r.Ask(false); err != nil || !waiting || !land.Held() {
		t.Fatalf("waiting %v held %v %v", waiting, land.Held(), err)
	}
	if s := status(); s != "restart waits for: butler turn on \"endless job\"\n" {
		t.Fatalf("status during the wait: %q", s)
	}
	eventually(t, "the wait has no end", func() bool { w, _ := r.Status(); return !w })
	if land.Held() || fired.Load() != 0 {
		t.Fatalf("held %v fired %d", land.Held(), fired.Load())
	}
	if s := status(); !strings.Contains(s, "given up") || !strings.Contains(s, `butler turn on "endless job"`) {
		t.Fatalf("status after the wait: %q", s)
	}
	if !land.TryStart("demo", "c0de0001") {
		t.Fatal("landings still refused")
	}
	land.Finish("demo")
	r.max = time.Minute
	if _, waiting, err := r.Ask(false); err != nil || !waiting { // a new ask waits again
		t.Fatalf("waiting %v %v", waiting, err)
	}
	if _, why := r.Status(); why != "" {
		t.Fatalf("old reason kept: %q", why)
	}
	end()
	eventually(t, "no restart after the turn", func() bool { return fired.Load() == 1 })
}

// The deadline of a wait that ended does not cut the next one, and a stop of core ends the wait.
func TestEndedWaitLeavesTheNextOneAlone(t *testing.T) {
	r, end, fired := restartFix(t)
	if _, err := r.butler.Say("main", "long job", "nest", ""); err != nil {
		t.Fatal(err)
	}
	r.poll, r.max = 20*time.Millisecond, 100*time.Millisecond
	if _, _, err := r.Ask(false); err != nil {
		t.Fatal(err)
	}
	fire := r.fire
	r.fire = func() error { return errors.New("no systemd") }
	if _, _, err := r.Ask(true); err == nil {
		t.Fatal("no error")
	}
	r.mu.Lock()
	r.fire, r.max = fire, time.Minute // the next wait is long
	r.mu.Unlock()
	if _, _, err := r.Ask(false); err != nil { // before the old waiter wakes up
		t.Fatal(err)
	}
	time.Sleep(200 * time.Millisecond)
	if waiting, why := r.Status(); !waiting || why != "" || !land.Held() {
		t.Fatalf("waiting %v %q held %v", waiting, why, land.Held())
	}
	r.Stop()
	end()
	eventually(t, "the turn does not end", func() bool { return len(r.Work()) == 0 })
	time.Sleep(100 * time.Millisecond)
	if fired.Load() != 0 || !land.Held() {
		t.Fatalf("fired %d held %v after the stop", fired.Load(), land.Held())
	}
}

// A stuck unread supervisor message is not sent again at each poll while the butler works.
func TestWaitDoesNotResendStuckMessages(t *testing.T) {
	r, end, fired := restartFix(t)
	var starts atomic.Int32
	r.sup = butler.New(butler.Options{Name: "supervisor", Dir: t.TempDir(),
		Pick:   func() (string, error) { return "a1", nil },
		Launch: func(string, string) (*exec.Cmd, error) { starts.Add(1); return nil, errors.New("no account") }})
	t.Cleanup(r.sup.Close)
	if !r.sup.TryHold() {
		t.Fatal("not held")
	}
	if _, err := r.sup.Say("main", "stuck", "nest", ""); err != nil {
		t.Fatal(err)
	}
	r.sup.Release()
	before := starts.Load()
	if before == 0 {
		t.Fatal("the message was not tried")
	}
	if _, err := r.butler.Say("main", "long job", "nest", ""); err != nil {
		t.Fatal(err)
	}
	if _, _, err := r.Ask(false); err != nil {
		t.Fatal(err)
	}
	time.Sleep(100 * time.Millisecond) // 20 polls
	if n := starts.Load(); n != before {
		t.Fatalf("the stuck message was sent %d more times", n-before)
	}
	end()
	eventually(t, "no restart after the turn", func() bool { return fired.Load() == 1 })
}

func TestRestartRefusedOutsideTheUnit(t *testing.T) {
	r, _, fired := restartFix(t)
	r.own = func() error { return errors.New("not the unit") }
	if _, _, err := r.Ask(true); err == nil || fired.Load() != 0 {
		t.Fatalf("%v %d", err, fired.Load())
	}
}

// restartCLI runs `crow core restart` against a core API over a unix socket.
func restartCLI(t *testing.T, h http.Handler, now bool) (out string, direct bool, err error) {
	t.Helper()
	sock := testSock(t, "core.sock")
	if h != nil {
		l, err := net.Listen("unix", sock)
		if err != nil {
			t.Fatal(err)
		}
		s := &httptest.Server{Listener: l, Config: &http.Server{Handler: h}}
		s.Start()
		defer s.Close()
	}
	var b bytes.Buffer
	err = restartWith(newCoreClient(sock).http, now, &b, func() error { direct = true; return nil },
		func() (int, error) { return -1, nil }) // a new pid: core is back
	return b.String(), direct, err
}

func TestRestartCommand(t *testing.T) {
	r, end, fired := restartFix(t)
	core := api.New(api.Options{Restart: r}).Handler(true)
	if _, err := r.butler.Say("main", "long job", "nest", ""); err != nil {
		t.Fatal(err)
	}
	out, direct, err := restartCLI(t, core, false)
	if err != nil || direct || !strings.Contains(out, "once this ends:\n  butler turn on \"long job\"\n") || fired.Load() != 0 {
		t.Fatalf("wait: %q %v %v", out, direct, err)
	}
	out, direct, err = restartCLI(t, core, true)
	if err != nil || direct || !strings.Contains(out, "restart now cuts:\n  butler turn on \"long job\"\ncore restarted\n") || fired.Load() != 1 {
		t.Fatalf("now: %q %v %v", out, direct, err)
	}
	end()

	if out, direct, err = restartCLI(t, nil, false); err != nil || !direct {
		t.Fatalf("a core that is down is started: %q %v %v", out, direct, err)
	}
	old := http.NotFoundHandler()
	if _, direct, err = restartCLI(t, old, false); err == nil || direct {
		t.Fatalf("an older core is not cut silently: %v %v", direct, err)
	}
	var b bytes.Buffer
	if err := installRestart(err, &b); err != nil || !strings.Contains(b.String(), "`crow core restart now`") {
		t.Fatalf("an install goes on past an older core: %q %v", b.String(), err)
	}
	if err := installRestart(errors.New("no systemd"), &b); err == nil {
		t.Fatal("an install hides a failed restart")
	}
	if out, direct, err = restartCLI(t, old, true); err != nil || !direct || !strings.Contains(out, "cannot name its work") {
		t.Fatalf("older core, now: %q %v %v", out, direct, err)
	}
}

// Landing checks leave the core's cgroup when core runs as a service.
func TestLandingCheckRunsInItsOwnScope(t *testing.T) {
	bin := t.TempDir()
	fake := "#!/bin/sh\necho \"$@\" >> " + bin + "/args\nwhile [ \"${1#--}\" != \"$1\" ]; do shift; done\nexec \"$@\"\n"
	if err := os.WriteFile(filepath.Join(bin, "systemd-run"), []byte(fake), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin+":"+os.Getenv("PATH"))
	t.Setenv("INVOCATION_ID", "")
	if out, err := runScoped(bin, "", "echo", "plain"); err != nil || out != "plain\n" {
		t.Fatalf("%q %v", out, err)
	}
	if _, err := os.Stat(filepath.Join(bin, "args")); err == nil {
		t.Fatal("scoped outside a service")
	}
	t.Setenv("INVOCATION_ID", "x")
	if out, err := runScoped(bin, "in", "sh", "-c", "cat; echo err >&2; exit 3"); err == nil || out != "inerr\n" {
		t.Fatalf("%q %v", out, err)
	}
	if s, err := runChecks([]string{"true"}, bin); err != nil || s != "" {
		t.Fatalf("%q %v", s, err)
	}
	b, _ := os.ReadFile(filepath.Join(bin, "args"))
	units := regexp.MustCompile(`(?m)^--user --scope --quiet --collect --unit=(\S+) \S+ sh -c`).FindAllStringSubmatch(string(b), -1)
	if len(units) != 2 || units[0][1] == units[1][1] || !strings.HasPrefix(units[0][1], landUnit(bin)) || !strings.HasPrefix(units[1][1], landUnit(bin)) {
		t.Fatalf("scopes %q: %s", units, b)
	}
	if landUnit(bin) == landUnit(bin+"2") {
		t.Fatal("two worktrees share a scope name")
	}
}

// After `restart now` the check of the cut landing still runs: the next landing of that run stops it,
// and leaves the check of another run alone. CROW_LIVE_SYSTEMD=1 runs it.
func TestNextLandingStopsTheOldCheck(t *testing.T) {
	if os.Getenv("CROW_LIVE_SYSTEMD") != "1" {
		t.Skip("set CROW_LIVE_SYSTEMD=1")
	}
	t.Setenv("INVOCATION_ID", "x")
	wt, other := t.TempDir(), t.TempDir()
	ended := make(chan string, 2)
	for _, cwd := range []string{wt, other} {
		go func() { _, _ = runScoped(cwd, "", "sh", "-c", "touch on; sleep 60"); ended <- cwd }()
		eventually(t, "the check did not start", func() bool { _, err := os.Stat(filepath.Join(cwd, "on")); return err == nil })
	}
	if err := stopOldChecks(wt); err != nil {
		t.Fatal(err)
	}
	select {
	case cwd := <-ended:
		if cwd != wt {
			t.Fatal("stopped the check of another run")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the old check still runs")
	}
	if err := stopOldChecks(wt); err != nil { // nothing left to stop
		t.Fatal(err)
	}
	select {
	case <-ended:
		t.Fatal("stopped the check of another run")
	case <-time.After(200 * time.Millisecond):
	}
	if err := stopOldChecks(other); err != nil {
		t.Fatal(err)
	}
	<-ended
}

// TestLandingCheckOutlivesItsService stops a real transient service while its check runs.
// CROW_LIVE_SYSTEMD=1 runs it.
func TestLandingCheckOutlivesItsService(t *testing.T) {
	if f := os.Getenv("CROW_SCOPE_CHILD"); f != "" { // the service: it runs one check
		_, _ = runChecks([]string{"touch " + f + ".on; sleep 2; echo late; touch " + f + ".end"}, "/tmp")
		return
	}
	if os.Getenv("CROW_LIVE_SYSTEMD") != "1" {
		t.Skip("set CROW_LIVE_SYSTEMD=1")
	}
	f := filepath.Join(t.TempDir(), "check")
	unit := "crow-scope-test-" + filepath.Base(filepath.Dir(filepath.Dir(f)))
	run := func(argv ...string) {
		t.Helper()
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if out, err := exec.CommandContext(ctx, argv[0], argv[1:]...).CombinedOutput(); err != nil {
			t.Fatalf("%v: %v %s", argv, err, out)
		}
	}
	run("systemd-run", "--user", "--collect", "--unit="+unit, "-p", "KillMode=mixed", "--setenv=CROW_SCOPE_CHILD="+f,
		os.Args[0], "-test.run=TestLandingCheckOutlivesItsService")
	exists := func(p string) func() bool { return func() bool { _, err := os.Stat(p); return err == nil } }
	eventually(t, "the check did not start", exists(f+".on"))
	run("systemctl", "--user", "stop", unit)
	if exists(f + ".end")() {
		t.Fatal("the check ended before the stop")
	}
	eventually(t, "the check died with its service", exists(f+".end"))
}

// A restart between the start of a queued run and its record would start that run twice.
func TestRestartWaitsForTheLaunchQueue(t *testing.T) {
	r, _, fired := restartFix(t)
	var calls atomic.Int32
	release := make(chan struct{})
	d := &launchDrain{logf: func(string, ...any) {}, run: func(context.Context) ([]byte, error) {
		calls.Add(1)
		<-release
		return []byte(`{"ok":true,"ran":[]}`), nil
	}}
	first := d.kick()
	work, waiting, err := r.Ask(false)
	if err != nil || !waiting || !slices.Equal(work, []string{"launch queue"}) {
		t.Fatalf("%q %v %v", work, waiting, err)
	}
	other := &launchDrain{logf: d.logf, run: d.run, name: "limit resume"}
	<-other.kick() // held: returns at once
	if calls.Load() > 1 || fired.Load() != 0 {
		t.Fatalf("launches %d, restarts %d while the restart waits", calls.Load(), fired.Load())
	}
	close(release)
	<-first
	eventually(t, "no restart after the drain", func() bool { return fired.Load() == 1 })
}

// A wait that ends without a restart lets launches start again.
func TestLaunchesGoOnAfterAFailedRestart(t *testing.T) {
	r, _, _ := restartFix(t)
	r.fire = func() error { return errors.New("no unit") }
	if _, _, err := r.Ask(false); err == nil {
		t.Fatal("no error")
	}
	if !launching.begin("launch queue") {
		t.Fatal("launches still held")
	}
	launching.end("launch queue")
}
