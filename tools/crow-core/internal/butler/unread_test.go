package butler

import (
	"bytes"
	"encoding/json"
	"errors"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// restarted is the next core on the same folder.
func (s steered) restarted() steered {
	s.t.Helper()
	s.Close()
	n := s
	n.Manager = New(s.o)
	s.t.Cleanup(n.Close)
	if err := n.Resume(); err != nil {
		s.t.Fatal(err)
	}
	return n
}

func (s steered) unread() string {
	b, _ := os.ReadFile(filepath.Join(s.o.Dir, "main", UnreadName))
	return string(b)
}

// times counts the messages claude read that contain text.
func (s steered) times(text string) int {
	n := 0
	for _, g := range s.got() {
		n += strings.Count(g, text)
	}
	return n
}

// unreadPair leaves "two" and "three" unread behind a held turn.
func unreadPair(t *testing.T, o Options) steered {
	t.Helper()
	s := newSteered(t, o)
	if err := s.Resume(); err != nil {
		t.Fatal(err)
	}
	s.say("hold one", "nest")
	s.held()
	s.say("two", "nest")
	s.say("three", "nest")
	return s
}

func (s steered) inOrder(when string) {
	s.t.Helper()
	all := strings.Join(s.got(), "\n")
	if s.times("two") != 1 || s.times("three") != 1 || s.times("hold one") != 1 || strings.Index(all, "two") > strings.Index(all, "three") {
		s.t.Fatalf("want two then three, once each: %q", s.got())
	}
	if strings.Count(all, when) != 2 {
		s.t.Fatalf("the timing line says %q: %q", when, s.got())
	}
	if u := s.unread(); u != "" {
		s.t.Fatalf("read messages still on disk: %s", u)
	}
}

// AC1
func TestClearHandsUnreadMessagesToTheNewChatButNotAStopOrder(t *testing.T) {
	s := unreadPair(t, Options{})
	s.say("/stop", "nest")
	s.say("Stop!", "nest")
	v, err := s.Clear("main")
	if err != nil {
		t.Fatal(err)
	}
	if len(v.Messages) != 2 || v.Messages[0].Text != "two" || v.Messages[1].Text != "three" || v.Messages[0].Seq <= v.Cleared || !v.Busy {
		t.Fatalf("new chat %+v", v)
	}
	s.until(func(v View) bool { return !v.Busy && s.times("three") > 0 })
	s.inOrder("before the owner cleared the chat")
	if s.times("top") != 0 {
		t.Fatalf("a stop order reached the new chat: %q", s.got())
	}
	b, _ := os.ReadFile(filepath.Join(s.o.Dir, "main", "messages.jsonl"))
	if n := strings.Count(string(b), `"text":"two"`); n != 1 {
		t.Fatalf("the transcript holds the message %d times", n)
	}
}

// AC2
func TestRestartSendsUnreadMessagesOnce(t *testing.T) {
	s := unreadPair(t, Options{})
	s = s.restarted()
	s.until(func(v View) bool { return !v.Busy && s.times("three") > 0 })
	s.inOrder("before the core restarted")
	n := len(s.got())
	s = s.restarted()
	if v, _ := s.Get("main", 0); v.Busy || v.Queued != 0 || len(s.got()) != n {
		t.Fatalf("a second restart sent something: %q", s.got())
	}
}

// The core died after claude read "two" and before it saved that.
func TestRestartDoesNotSendAMessageTheSessionShowsAsRead(t *testing.T) {
	var session string
	var asked int
	s := unreadPair(t, Options{Delivered: func(_, id string, uuids []string) map[string]bool {
		session, asked = id, len(uuids)
		return map[string]bool{uuids[0]: true}
	}})
	s = s.restarted()
	s.until(func(v View) bool { return !v.Busy && s.times("three") > 0 })
	if s.times("two") != 0 || session != "S" || asked != 2 {
		t.Fatalf("session %q, %d asked, turns %q", session, asked, s.got())
	}
}

func TestUnreadMessagesWaitWhenNoProcessStarts(t *testing.T) {
	s := unreadPair(t, Options{})
	ok := s.o.Launch
	s.o.Launch = func(string, string) (*exec.Cmd, error) { return nil, errors.New("no account") }
	s = s.restarted()
	s.until(func(v View) bool { return has(v, "note", "no account") && !v.Busy && v.Queued == 2 })
	s.o.Launch = ok
	s = s.restarted()
	s.until(func(v View) bool { return !v.Busy && s.times("three") > 0 })
	s.inOrder("before the core restarted")
}

func TestNextMessageGoesBehindTheUnreadOnes(t *testing.T) {
	s := unreadPair(t, Options{})
	ok := s.o.Launch
	s.o.Launch = func(string, string) (*exec.Cmd, error) { return nil, errors.New("no account") }
	s = s.restarted()
	s.until(func(v View) bool { return has(v, "note", "no account") })
	s.Manager.o.Launch = ok
	s.say("four", "nest")
	s.until(func(v View) bool { return !v.Busy && s.times("four") > 0 })
	s.inOrder("before the core restarted")
	if all := strings.Join(s.got(), "\n"); strings.Index(all, "three") > strings.Index(all, "four") {
		t.Fatalf("turns %q", s.got())
	}
}

// A test build on the live folder neither sends nor drops what the live core keeps.
func TestASecondCoreLeavesUnreadMessagesAlone(t *testing.T) {
	s := unreadPair(t, Options{})
	before := s.unread()
	other := New(s.o)
	defer other.Close()
	if other.Resume() == nil {
		t.Fatal("two cores keep the same folder")
	}
	if _, err := other.Clear("main"); err != nil {
		t.Fatal(err)
	}
	if got := s.unread(); before == "" || got != before {
		t.Fatalf("unread.json changed: %s", got)
	}
}

// launch swaps how the next process starts.
func (s steered) launch(f func(string, string) (*exec.Cmd, error)) {
	c, err := s.get("main")
	if err != nil {
		s.t.Fatal(err)
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	s.o.Launch = f
}

func noAccount(string, string) (*exec.Cmd, error) { return nil, errors.New("no account free") }

// kept checks that the texts are queued in order, in memory and in unread.json.
func (s steered) kept(texts ...string) {
	s.t.Helper()
	c, err := s.get("main")
	if err != nil {
		s.t.Fatal(err)
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	var mem, disk []string
	for _, q := range c.queue {
		mem = append(mem, q.text)
	}
	var list []unreadMsg
	_ = json.Unmarshal([]byte(s.unread()), &list)
	for _, u := range list {
		disk = append(disk, u.Text)
	}
	if !slices.Equal(mem, texts) || !slices.Equal(disk, texts) {
		s.t.Fatalf("want %q kept, queue %q, unread.json %q", texts, mem, disk)
	}
}

// A process that starts and exits before it reads anything loses no resent message, and is not
// started forever.
func TestResentMessagesSurviveAProcessThatExitsUnread(t *testing.T) {
	for _, how := range []string{"restart", "clear"} {
		t.Run(how, func(t *testing.T) {
			s := unreadPair(t, Options{})
			ok := s.o.Launch
			var starts atomic.Int32
			s.launch(func(string, string) (*exec.Cmd, error) {
				starts.Add(1)
				return exec.Command("sh", "-c", "read l; sleep 0.05; exit 3"), nil
			})
			if how == "restart" {
				s = s.restarted()
			} else if _, err := s.Clear("main"); err != nil {
				t.Fatal(err)
			}
			s.until(func(v View) bool { return !v.Busy && has(v, "note", "keeps stopping") })
			s.kept("two", "three")
			if n := starts.Load(); n != maxTries+1 {
				t.Fatalf("%d processes started", n)
			}
			s.launch(ok)
			s.say("four", "nest")
			s.until(func(v View) bool { return !v.Busy && s.times("four") > 0 })
			if s.times("two") != 1 || s.times("three") != 1 {
				t.Fatalf("turns %q", s.got())
			}
			s.kept()
		})
	}
}

// Stop on a resent message claude never read drops it: the owner asked for that.
func TestStopDropsAResentMessageTheProcessNeverReads(t *testing.T) {
	s := newSteered(t, Options{CutWait: 100 * time.Millisecond})
	if err := s.Resume(); err != nil {
		t.Fatal(err)
	}
	s.say("hold one", "nest")
	s.held()
	s.say("two", "nest")
	s.launch(func(string, string) (*exec.Cmd, error) { return exec.Command("sleep", "30"), nil })
	if _, err := s.Clear("main"); err != nil {
		t.Fatal(err)
	}
	_, _ = s.Interrupt("main")
	s.until(func(v View) bool { return !v.Busy && has(v, "note", "Stopped.") })
	s.kept()
}

func TestUnreadMessagesStayWhenTheProcessDiesAndNoneStarts(t *testing.T) {
	s := unreadPair(t, Options{})
	s.launch(noAccount)
	c, _ := s.get("main")
	c.mu.Lock()
	_ = c.proc.cmd.Process.Kill()
	c.mu.Unlock()
	s.until(func(v View) bool { return !v.Busy && has(v, "note", "could not continue") })
	s.kept("two", "three")
}

func TestOwnerTurnsStayWhenTheMoveToAnotherAccountFails(t *testing.T) {
	s := newSteered(t, Options{})
	if err := s.Resume(); err != nil {
		t.Fatal(err)
	}
	s.launch(func(string, string) (*exec.Cmd, error) {
		return exec.Command("sh", "-c", `read l; read l
echo '{"type":"result","is_error":true,"result":"Claude AI usage limit reached","session_id":"S"}'
read l`), nil
	})
	s.say("one", "nest")
	s.say("notice", "core")
	s.launch(noAccount)
	s.say("two", "nest")
	s.until(func(v View) bool { return !v.Busy && has(v, "note", "could not move") })
	s.kept("one", "two")
}

func TestRestartDropsAStopOrder(t *testing.T) {
	s := unreadPair(t, Options{})
	s.say("/stop", "nest")
	s.launch(noAccount)
	s = s.restarted()
	s.until(func(v View) bool { return has(v, "note", "no account free") })
	s.kept("two", "three")
}

func TestAFailedWriteOfUnreadMessagesIsLoggedOnce(t *testing.T) {
	var out bytes.Buffer
	log.SetOutput(&out)
	defer log.SetOutput(os.Stderr)
	s := newSteered(t, Options{})
	c, err := s.get("main")
	if err != nil {
		t.Fatal(err)
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	s.lock = os.Stderr // this manager keeps the file; Close is not reached with it
	defer func() { s.lock = nil }()
	path := filepath.Join(c.dir, UnreadName)
	lines := func(want int, when string) {
		t.Helper()
		s.saveUnread(c)
		s.saveUnread(c)
		if n := strings.Count(out.String(), "unread messages not saved"); n != want {
			t.Fatalf("%s: %d lines, want %d: %s", when, n, want, out.String())
		}
	}
	c.queue = []turn{{text: "two", surface: "nest"}}
	lines(1, "write in a missing folder")
	if err := os.MkdirAll(c.dir, 0o700); err != nil {
		t.Fatal(err)
	}
	lines(1, "write that works")
	// A folder with a file in its place cannot be removed.
	_ = os.Remove(path)
	if err := os.MkdirAll(filepath.Join(path, "x"), 0o700); err != nil {
		t.Fatal(err)
	}
	c.queue = nil
	lines(2, "remove")
}
