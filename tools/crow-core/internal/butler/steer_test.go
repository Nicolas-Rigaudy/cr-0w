package butler

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// steerFake acts as claude on what the bridge relies on: it reports a message when it reads it,
// reads new messages at a tool boundary ("boundary" file), ends a turn on an interrupt, and opens
// a turn on messages still unread when one ends. A message with "hold" keeps its turn open until
// the "go" file exists; "die" ends the process on the spot; "bg" ends a background command later.
const steerFake = `
import json, os, sys, threading, time, queue
def orphan():  # a fake outlives its test otherwise, and holds the temp folder
    me = os.getppid()
    while os.getppid() == me and os.path.exists(sys.argv[0]): time.sleep(.2)
    os._exit(0)
threading.Thread(target=orphan, daemon=True).start()
d = sys.argv[1]
q, cut = queue.Queue(), threading.Event()
def out(**e): print(json.dumps(e), flush=True)
def has(f): return os.path.exists(os.path.join(d, f))
def read():
    for l in sys.stdin:
        e = json.loads(l)
        if e['type'] == 'control_request':
            sub = e['request']['subtype']; out(type='control_response')
            open(os.path.join(d, 'control.log'), 'a').write(sub + '\n')
            if sub == 'interrupt': cut.set()
            if sub == 'background_tasks' and has('cmd'): open(os.path.join(d, 'boundary'), 'w')
            continue
        out(type='command_lifecycle', command_uuid=e['uuid'], state='queued'); q.put(e)
    os._exit(0)
def take(e):
    out(type='command_lifecycle', command_uuid=e['uuid'], state='started')
    t = e['message']['content']
    open(os.path.join(d, 'in.log'), 'a').write(json.dumps(t) + '\n')
    return t
def text(t): out(type='assistant', message={'content': [{'type': 'text', 'text': t}]})
threading.Thread(target=read, daemon=True).start()
while True:
    e = q.get(); cut.clear() # before take reports the read: core may interrupt from then on
    ts = [take(e)]
    while not q.empty(): ts.append(take(q.get()))
    out(type='system', subtype='init', session_id='S')
    if 'die' in ts[0]:
        while q.empty(): time.sleep(.01)
        os._exit(3)
    stop = False
    if any('hold' in t for t in ts):
        out(type='stream_event', event={'type': 'content_block_delta', 'delta': {'type': 'text_delta', 'text': 'half'}})
        while not has('go') and not cut.is_set():
            if has('late') and not q.empty():
                os.remove(os.path.join(d, 'late')); open(os.path.join(d, 'cmd'), 'w')
                out(type='system', subtype='task_started')
            if has('boundary') and not q.empty(): text('joined: ' + take(q.get()))
            time.sleep(.01)
        stop = cut.is_set()
    if stop:
        out(type='result', subtype='error_during_execution', is_error=True, terminal_reason='aborted_tools', session_id='S'); continue
    text('re: ' + ' + '.join(ts))
    if 'bg' in ts[0]: out(type='system', subtype='background_tasks_changed', tasks=[{}])
    out(type='result', subtype='success', session_id='S')
    if 'bg' in ts[0]:
        while not has('bgdone'): time.sleep(.01)
        out(type='system', subtype='background_tasks_changed', tasks=[])
        text('command ended'); out(type='result', subtype='success', session_id='S')
`

type steered struct {
	*Manager
	t   *testing.T
	dir string
}

func newSteered(t *testing.T, o Options) steered {
	t.Helper()
	s := steered{t: t, dir: t.TempDir()}
	script := filepath.Join(s.dir, "claude.py")
	if err := os.WriteFile(script, []byte(steerFake), 0o600); err != nil {
		t.Fatal(err)
	}
	o.Dir, o.OwnerFirst = t.TempDir(), true
	o.Pick = func() (string, error) { return "a1", nil }
	o.Launch = func(string, string) (*exec.Cmd, error) { return exec.Command("python3", script, s.dir), nil }
	s.Manager = New(o)
	t.Cleanup(s.Close)
	return s
}

func (s steered) say(text, surface string) {
	s.t.Helper()
	if _, err := s.Say("main", text, surface, ""); err != nil {
		s.t.Fatal(err)
	}
}

func (s steered) touch(f string) {
	s.t.Helper()
	if err := os.WriteFile(filepath.Join(s.dir, f), nil, 0o600); err != nil {
		s.t.Fatal(err)
	}
}

func (s steered) until(ok func(View) bool) View {
	s.t.Helper()
	return wait(s.t, s.Manager, "main", ok)
}
func (s steered) held() { s.t.Helper(); s.until(func(v View) bool { return v.Partial == "half" }) }

func has(v View, role, text string) bool {
	return slices.ContainsFunc(v.Messages, func(x Msg) bool { return x.Role == role && strings.Contains(x.Text, text) })
}

func (s steered) got() []string {
	b, _ := os.ReadFile(filepath.Join(s.dir, "in.log"))
	var out []string
	for _, l := range strings.Split(strings.TrimSpace(string(b)), "\n") {
		var t string
		_ = json.Unmarshal([]byte(l), &t)
		out = append(out, t)
	}
	return out
}

func TestOwnerMessageIsReadDuringTheTurn(t *testing.T) {
	s := newSteered(t, Options{})
	s.touch("boundary")
	s.say("hold one", "nest")
	s.held()
	s.say("two", "nest")
	v := s.until(func(v View) bool { return has(v, "crow", "joined: [nest] (sent") })
	if !v.Busy || v.Queued != 0 {
		t.Fatalf("the first turn goes on: busy %v queued %d", v.Busy, v.Queued)
	}
	s.touch("go")
	s.until(func(v View) bool { return !v.Busy && has(v, "crow", "re: [nest] hold one") })
}

// A message moves the running command to the background, so claude reads it right away.
func TestOwnerMessageMovesTheRunningCommandToTheBackground(t *testing.T) {
	for _, when := range []string{"cmd", "late"} { // before the message, after it
		t.Run(when, func(t *testing.T) {
			s := newSteered(t, Options{})
			s.touch(when)
			s.say("hold", "nest")
			s.held()
			s.say("you there?", "nest")
			s.until(func(v View) bool { return has(v, "crow", "joined: ") })
			b, _ := os.ReadFile(filepath.Join(s.dir, "control.log"))
			if strings.Contains(string(b), "interrupt") {
				t.Errorf("the turn was cut: %s", b)
			}
			s.touch("go")
			s.until(func(v View) bool { return !v.Busy })
		})
	}
}

func TestUnreadMessageKeepsTheChatBusyUntilAnswered(t *testing.T) {
	s := newSteered(t, Options{})
	s.say("hold one", "nest")
	s.held()
	s.say("two", "nest")
	s.say("three", "nest")
	if v, _ := s.Get("main", 0); v.Queued != 2 {
		t.Fatalf("queued %d", v.Queued)
	}
	s.touch("go")
	v := s.until(func(v View) bool { return !v.Busy })
	if !has(v, "crow", "two + ") || v.Queued != 0 {
		t.Fatalf("idle before the answer: %+v", v.Messages)
	}
}

func TestInterruptStopsAndTheChatGoesOn(t *testing.T) {
	s := newSteered(t, Options{})
	s.say("hold one", "nest")
	s.held()
	if _, err := s.Interrupt("main"); err != nil {
		t.Fatal(err)
	}
	v := s.until(func(v View) bool { return !v.Busy })
	if !has(v, "note", "Stopped.") || has(v, "note", "error") || !has(v, "crow", "half") || !v.Running {
		t.Fatalf("messages %+v running %v", v.Messages, v.Running)
	}
	s.say("two", "nest")
	s.until(func(v View) bool { return !v.Busy && has(v, "crow", "re: [nest] two") })
	if v, err := s.Interrupt("main"); err != nil || v.Busy {
		t.Fatalf("idle interrupt: %+v %v", v, err)
	}
}

// An interrupt sent before claude read the turn waits for it: claude would ignore it.
func TestInterruptRightAfterSendIsNotLost(t *testing.T) {
	s := newSteered(t, Options{})
	s.say("hold one", "nest")
	_, _ = s.Interrupt("main")
	s.until(func(v View) bool { return !v.Busy && has(v, "note", "Stopped.") })
}

func TestInterruptEndsAStuckProcess(t *testing.T) {
	s := newSteered(t, Options{CutWait: 200 * time.Millisecond})
	s.o.Launch = func(string, string) (*exec.Cmd, error) { return exec.Command("sleep", "30"), nil }
	s.say("one", "nest")
	_, _ = s.Interrupt("main")
	if v := s.until(func(v View) bool { return !v.Busy }); v.Running || !has(v, "note", "Stopped.") {
		t.Fatalf("view %+v", v)
	}
}

func TestOwnerGoesBeforeACoreTurnWhichRunsAgain(t *testing.T) {
	s := newSteered(t, Options{Mode: OwnerMode})
	s.say("hold notice", "core")
	s.held()
	s.say("two", "nest")
	s.until(func(v View) bool { return has(v, "crow", "re: [nest]") })
	s.touch("go")
	v := s.until(func(v View) bool { return !v.Busy })
	got := s.got()
	if len(got) != 3 || !strings.Contains(got[1], "two") || !strings.Contains(got[2], "sent again") || !strings.Contains(got[2], "hold notice") {
		t.Fatalf("turns %q", got)
	}
	if has(v, "note", "Stopped") {
		t.Fatalf("the owner did not press Stop: %+v", v.Messages)
	}
	if b, _ := os.ReadFile(filepath.Join(s.o.Dir, "main", "turn")); string(b) != "other" {
		t.Fatalf("the core turn runs without the owner's rights, got %q", b)
	}
}

// Without OwnerFirst (the supervisor) a core turn is never cut.
func TestCoreTurnIsNotCutWithoutOwnerFirst(t *testing.T) {
	s := newSteered(t, Options{})
	s.o.OwnerFirst = false
	s.say("hold notice", "core")
	s.held()
	s.say("two", "nest")
	s.touch("go")
	s.until(func(v View) bool { return !v.Busy && len(crow(v)) == 2 })
	if got := s.got(); len(got) != 2 || !strings.HasPrefix(got[0], "[core]") {
		t.Fatalf("turns %q", got)
	}
}

func TestUnreadMessageSurvivesAProcessDeath(t *testing.T) {
	s := newSteered(t, Options{})
	s.say("die", "nest")
	s.until(func(v View) bool { return len(s.got()) == 1 && s.got()[0] != "" })
	s.say("two", "nest")
	v := s.until(func(v View) bool { return !v.Busy && len(crow(v)) == 1 })
	if !has(v, "crow", "two") {
		t.Fatalf("messages %+v", v.Messages)
	}
}

func TestBackgroundCommandKeepsTheProcessAndReports(t *testing.T) {
	s := newSteered(t, Options{Idle: 50 * time.Millisecond})
	s.say("bg", "nest")
	s.until(func(v View) bool { return !v.Busy && len(crow(v)) == 1 })
	time.Sleep(200 * time.Millisecond)
	if v, _ := s.Get("main", 0); !v.Running {
		t.Fatal("the idle stop killed a background command")
	}
	s.touch("bgdone")
	s.until(func(v View) bool { return has(v, "crow", "command ended") && !v.Busy && !v.Running })
}

func TestAccountChangeDuringATurnDoesNotHangTheChat(t *testing.T) {
	s := newSteered(t, Options{})
	s.say("hold one", "nest")
	s.held()
	if err := s.SetAccount("main", "a2"); err != nil {
		t.Fatal(err)
	}
	s.touch("go")
	s.until(func(v View) bool { return !v.Busy && !v.Running && has(v, "note", "account changed to a2") })
	s.say("two", "nest")
	s.until(func(v View) bool { return !v.Busy && has(v, "crow", "two") })
	if meta, _ := s.Meta("main"); meta.Account != "a2" {
		t.Fatalf("account %q", meta.Account)
	}
}

// A message typed while an ask waits frees the turn and allows nothing.
func TestMessageSetsAnOpenAskAside(t *testing.T) {
	s := newSteered(t, Options{})
	s.say("hold one", "nest")
	s.held()
	res := make(chan bool, 1)
	var why string
	go func() {
		var ok bool
		ok, why, _, _ = s.Permission(context.Background(), "main", "Bash", json.RawMessage(`{"command":"git push"}`))
		res <- ok
	}()
	openAsk(t, s.Manager, "main")
	s.say("why do you need this?", "nest")
	if ok := <-res; ok || !strings.Contains(why, "no Allow and no refusal") {
		t.Fatalf("allow %v why %q", ok, why)
	}
	s.touch("go")
	s.until(func(v View) bool { return !v.Busy })
}

// item_544: a message that joins a running turn says that the earlier asks still count; one that opens a
// turn and a bare stop do not.
func TestAMessageMidTurnSaysTheEarlierAsksAreOpen(t *testing.T) {
	s := unreadPair(t, Options{})
	s.say("stop", "nest")
	s.touch("go")
	s.until(func(v View) bool { return !v.Busy && s.times("stop") == 1 })
	for _, got := range s.got() {
		owner := strings.HasSuffix(got, "two") || strings.HasSuffix(got, "three")
		if strings.Contains(got, stillOpen) != owner {
			t.Errorf("hint on the wrong message: %q", got)
		}
	}
}
