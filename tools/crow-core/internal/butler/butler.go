// Package butler runs the butler conversations (item_176): one long-lived `claude -p`
// stream-json process per conversation whose only tools are the core MCP tools. The
// bridge serialises turns, keeps the transcript on disk, stops an idle process and
// resumes it on the next message. A change of account starts a fresh process seeded
// with the last turns of the transcript.
package butler

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// ToolPrefix names the core tools. The butler holds them and the hub session tools; a
// settings layer and a hook bound what those may touch (item_252).
const ToolPrefix = "mcp__core__"

// PermissionMode is the default mode a process runs in (the supervisor). What its settings
// neither allow nor deny goes to the permission prompt tool, or is refused without one.
const PermissionMode = "default"

// OwnerMode is the butler's mode: the one cdx gives a normal session (permission `full`), so
// the owner's order runs as it would in a terminal (item_421). Hook asks still reach the
// prompt tool: the hub guard's, and the butler guard's on core and agent turns (TurnEnv).
const OwnerMode = "bypassPermissions"

// TurnEnv names the file that says whose turn is running: "owner", "wrap" or "other". The butler
// guard asks on every non-read call when it is not the owner's; a wrap may edit the threads file.
const TurnEnv = "CROW_BUTLER_TURN"

// PromptTool answers the butler's permission asks through core (ask.go).
const PromptTool = ToolPrefix + "permission_prompt"

// ConvEnv names the conversation a butler process belongs to, for the core MCP server.
const ConvEnv = "CROW_BUTLER_CONV"

// Msg is one transcript line.
type Msg struct {
	Seq     int       `json:"seq"`
	TS      string    `json:"ts"`
	Role    string    `json:"role"` // you, crow, tool, note, clear, fresh
	Text    string    `json:"text"`
	Surface string    `json:"surface,omitempty"`
	Account string    `json:"account,omitempty"`
	Chips   []Chip    `json:"chips,omitempty"`
	Ask     *InboxAsk `json:"ask,omitempty"` // role "ask": a supervisor Inbox ask (item_415)
}

// InboxAsk is a supervisor Inbox ask announced in the chat. A small one is answered from
// the chat with the option buttons; a big one (Big) opens in the Inbox.
type InboxAsk struct {
	ID        string   `json:"id"`
	Child     string   `json:"child,omitempty"`
	Project   string   `json:"project,omitempty"`
	Question  string   `json:"question"`
	Options   []string `json:"options,omitempty"`
	Recommend int      `json:"recommend,omitempty"` // 1-based, 0 for none
	Big       bool     `json:"big,omitempty"`
}

// Chip is an action the reply offers; Nest opens Href.
type Chip struct {
	Label string `json:"label"`
	Href  string `json:"href"`
}

// Meta is the conversation state kept across processes.
type Meta struct {
	SessionID string `json:"session_id,omitempty"`
	Account   string `json:"account,omitempty"` // account the session lives on
	// Pinned is the account the owner chose; empty means auto. Kept apart from Account so a
	// restart does not turn an auto-picked account into a pin that never moves on a limit.
	Pinned string   `json:"pinned,omitempty"`
	Tools  []string `json:"tools,omitempty"` // from the last init event
	Args   []string `json:"args,omitempty"`  // launch args of the last process
	Gen    string   `json:"gen,omitempty"`   // launch generation the session was made with
	// Announced holds the supervisor asks already posted in this conversation (item_415).
	Announced []string `json:"announced,omitempty"`
	// Ctx is the session's context size in tokens at its last reply (item_254).
	Ctx int `json:"ctx,omitempty"`
}

// View is GET /api/butler/{conv}.
type View struct {
	Conv     string   `json:"conv"`
	Messages []Msg    `json:"messages"`
	Partial  string   `json:"partial"` // text of the reply being written
	Busy     bool     `json:"busy"`
	Queued   int      `json:"queued"`
	Running  bool     `json:"running"` // a process is up
	Account  string   `json:"account"` // account the next turn runs on; empty = auto
	Last     int      `json:"last"`    // highest seq
	Cleared  int      `json:"cleared"` // seq of the last clear; messages up to it are hidden
	Tools    []string `json:"tools,omitempty"`
	Asks     []Ask    `json:"asks"`          // open permission and question asks (item_253, item_474)
	Ctx      int      `json:"ctx,omitempty"` // context tokens of the live session
}

// Launcher builds the process for a conversation turn. account is resolved (never
// empty); resume is the session to continue, empty for a fresh one.
type Launcher func(account, resume string) (*exec.Cmd, error)

// Options builds a Manager.
type Options struct {
	OwnerBack func() string          // the owner wrote: ends away mode and returns its report, "" when off (runbooks/away-mode.md)
	Dir       string                 // transcripts and meta, one folder per conversation
	Launch    Launcher               // nil refuses every turn
	Pick      func() (string, error) // auto account
	Idle      time.Duration          // stop an idle process after this (default 30 min)
	Now       func() time.Time
	Seed      int // transcript turns replayed into a fresh session (default 10)
	// LoginHint is the command that signs an account in again, shown when a turn fails on login.
	LoginHint func(account string) string
	// Gen names the launch shape (cwd, settings). A session made under another one is not
	// resumed: the transcript seeds a fresh session instead.
	Gen string
	// AskWait is how long a permission ask waits on the owner (default AskWait).
	AskWait time.Duration
	// Mode is the permission mode the process must start in (default PermissionMode).
	Mode string
	// Acted records a call run on the owner's order with the message it acted on (item_421).
	Acted func(conv, tool, text, order string)
	// CtxCap is the context size past which the butler wraps and starts fresh (default CtxCap).
	CtxCap int
	// Threads is the open threads file the wrap writes and the fresh session reads.
	Threads string
	// Wrap and Fresh replace WrapPrompt and FreshPrompt (the supervisor writes its own hand-off note).
	Wrap  func(ctx, cap int) string
	Fresh func() string
	// PickSkip picks the auto account outside skip, the accounts cut by a usage limit.
	// Nil leaves the next pick to Pick.
	PickSkip func(skip []string) (string, error)
	// LimitHold is how long an account cut by a usage limit is skipped (default 5h).
	LimitHold time.Duration
	// OwnerFirst lets an owner message cut a running core turn, which runs again after it.
	// Without it the message waits for the core turn to end.
	OwnerFirst bool
	// CutWait is how long an interrupted turn may take to end (default CutWait).
	CutWait time.Duration
	// Delivered reports which messages claude's own record of a session shows as read (Resume).
	Delivered func(account, session string, uuids []string) map[string]bool
	// Timed receives how long each owner message waited, once it is settled (item_540).
	Timed func(Timing)
	// Name is the agent named in transcript notes (default "butler").
	Name string
}

// CtxCap is the default context cap of a butler session (item_254).
const CtxCap = 120_000

// Manager owns every conversation.
type Manager struct {
	o     Options
	mu    sync.Mutex
	convs map[string]*conv
	lock  *os.File // held by the manager that keeps unread.json (Resume)
	live  atomic.Pointer[func() string]
	hold  bool // a core restart is on its way: start no turn. Written with mu and every conv's mu held
}

// liveWait bounds the read of the live state: past it the owner's message goes without.
const liveWait = 1500 * time.Millisecond

// SetLive sets what tells the live state to add to each owner message (item_540). core sets it once
// its API is built, after New.
func (m *Manager) SetLive(f func() string) { m.live.Store(&f) }

// liveState is the live state now, "" without one or when it takes longer than liveWait.
func (m *Manager) liveState() string {
	f := m.live.Load()
	if f == nil {
		return ""
	}
	got := make(chan string, 1)
	go func() {
		defer func() {
			if r := recover(); r != nil {
				log.Printf("butler: live state failed, message sent without it: %v", r)
				got <- ""
			}
		}()
		got <- (*f)()
	}()
	select {
	case s := <-got:
		return s
	case <-time.After(liveWait):
		log.Printf("butler: live state took over %s, message sent without it", liveWait)
		return ""
	}
}

// New returns a manager.
func New(o Options) *Manager {
	if o.Idle <= 0 {
		o.Idle = 30 * time.Minute
	}
	if o.Now == nil {
		o.Now = time.Now
	}
	if o.Seed <= 0 {
		o.Seed = 10
	}
	if o.CtxCap <= 0 {
		o.CtxCap = CtxCap
	}
	if o.LimitHold <= 0 {
		o.LimitHold = 5 * time.Hour
	}
	if o.CutWait <= 0 {
		o.CutWait = CutWait
	}
	if o.Name == "" {
		o.Name = "butler"
	}
	return &Manager{o: o, convs: map[string]*conv{}}
}

var convID = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,39}$`)

// ErrConv is returned for a malformed conversation id.
var ErrConv = errors.New("conversation: want 1-40 chars of a-z, 0-9 and -")

type conv struct {
	id       string
	dir      string
	mu       sync.Mutex
	meta     Meta
	want     string // account the owner chose; empty = auto
	msgs     []Msg
	partial  strings.Builder
	busy     bool
	queue    []turn
	held     []*held // owner messages whose live state is being read, oldest first (item_540)
	proc     *proc
	timer    *time.Timer
	chips    []Chip               // gathered from tool results during the turn
	seed     bool                 // next turn starts a fresh session: prefix the last turns
	authFail bool                 // the current turn failed on login
	asks     map[string]*Ask      // open permission asks by id (item_253)
	wrapping bool                 // the running turn is the core wrap turn (item_254)
	fresh    bool                 // next turn opens the session after a wrap: read the threads first
	last     turn                 // the turn sent last, sent again on the next account after a usage limit
	limitHit bool                 // the current turn stopped on a usage limit
	limited  map[string]time.Time // accounts cut by a usage limit, by when
	resets   map[string]time.Time // reset time a limit result named, by account
	reset    time.Time            // reset time of the current turn's limit result
	joined   []turn               // owner messages read during the running turn, after last
	clocks   []*clock             // owner messages being timed (timing.go)

	sending    *turn  // out of the queue, its process not started yet
	unreadDisk []byte // unread.json as last written
	unreadErr  bool   // the last write of unread.json failed, and the log says so
	closed     bool   // Close ran: unread.json stays for the next core
}

type turn struct {
	text, surface, view string
	seq                 int    // its message in the transcript
	wrap                bool   // core wrap turn: the session ends after it
	sent                *asOf  // set on an owner turn (item_508)
	late                late   // why claude reads it after it was sent; the timing line says so
	again               bool   // a core turn the owner's message cut, sent again
	tries               int    // times its process died before reading it
	live                string // core's live state as the owner sent it (item_540)
	back                string // the away report claude reads with the message
}

// held is an owner message core has and claude does not yet: its live state is being read. It is in the
// transcript and in unread.json from the start, so a stop, a Clear or a restart sees it.
type held struct {
	t   turn
	msg Msg
	err error // the process did not start
}

// asOf is what the owner had read when they sent a message.
type asOf struct {
	at      time.Time
	seq     int    // the message's own seq: replies past it came later
	read    string // first words of the last finished reply
	partial string // first words of the reply still streaming
}

// asOfWords bounds each quoted reply in the timing line, in characters.
const asOfWords = 120

// asOf records what the owner can read as they send msg. c.mu is held.
func (c *conv) asOf(msg Msg, at time.Time) *asOf {
	a := &asOf{at: at, seq: msg.Seq, partial: oneLine(c.partial.String(), asOfWords)}
	for i := len(c.msgs) - 1; i >= 0 && c.msgs[i].Role != "clear"; i-- {
		if c.msgs[i].Role == "crow" {
			a.read = oneLine(c.msgs[i].Text, asOfWords)
			break
		}
	}
	return a
}

// asOfLine tells the model when a queued message was sent and what the owner had read by then.
// c.mu is held.
func (c *conv) asOfLine(a *asOf, why late, now time.Time) string {
	n := 0
	for i := len(c.msgs) - 1; i >= 0 && c.msgs[i].Seq > a.seq; i-- {
		if c.msgs[i].Role == "crow" {
			n++
		}
	}
	when := "while you were working"
	if n == 1 {
		when = "before your last reply finished"
	} else if n > 1 {
		when = fmt.Sprintf("before your last %d replies finished", n)
	}
	switch why {
	case lateRestart:
		when = "before the core restarted"
	case lateNewChat:
		when = "before the owner cleared the chat"
	}
	layout := time.TimeOnly
	if a.at.Format(time.DateOnly) != now.Format(time.DateOnly) {
		layout = time.DateTime
	}
	line := fmt.Sprintf("(sent %s, %s", a.at.Format(layout), when)
	if n > 0 || now.Sub(a.at) >= time.Second {
		line += "; delivered " + now.Format(time.TimeOnly)
	}
	line += ". "
	if a.read == "" {
		line += "No finished reply by then."
	} else {
		line += `Last finished reply by then: "` + a.read + `".`
	}
	if a.partial != "" {
		line += ` Still being written then: "` + a.partial + `".`
	}
	return line + ")\n"
}

type proc struct {
	cmd    *exec.Cmd
	stdin  io.WriteCloser
	stderr *tail
	done   chan struct{}

	unread  []written // on stdin, not read by claude yet
	reports bool      // claude reports when it reads a message
	between bool      // a turn ended with messages unread: claude opens the next one on them
	auto    bool      // claude opened the running turn itself (a background command ended)
	tasks   int       // background commands running
	cut     cut       // the running turn is being interrupted
	cutSent bool
}

func (m *Manager) get(id string) (*conv, error) {
	if !convID.MatchString(id) {
		return nil, ErrConv
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if c, ok := m.convs[id]; ok {
		return c, nil
	}
	c := &conv{id: id, dir: filepath.Join(m.o.Dir, id)}
	if err := c.load(); err != nil {
		return nil, err
	}
	c.want = c.meta.Pinned
	m.convs[id] = c
	return c, nil
}

// Get returns the messages after seq after.
func (m *Manager) Get(id string, after int) (View, error) {
	c, err := m.get(id)
	if err != nil {
		return View{}, err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.view(after), nil
}

// waiting counts the messages claude has not read, the one that opens the turn aside. c.mu is held.
func (c *conv) waiting() int {
	n := len(c.queue) + len(c.held)
	if !c.busy && len(c.held) > 0 {
		n-- // it opens the turn
	}
	if c.proc != nil {
		for _, w := range c.proc.unread {
			if !w.lead {
				n++
			}
		}
	}
	return n
}

// working reports a running turn or a message about to start one. c.mu is held.
func (c *conv) working() bool { return c.busy || len(c.held) > 0 }

func (c *conv) view(after int) View {
	v := View{Conv: c.id, Messages: []Msg{}, Partial: c.partial.String(), Busy: c.working(), Queued: c.waiting(),
		Running: c.proc != nil, Account: c.want, Tools: c.meta.Tools, Asks: c.openAsks(), Ctx: c.meta.Ctx}
	for _, msg := range c.msgs {
		if msg.Role == "clear" {
			v.Cleared = msg.Seq
			v.Messages = v.Messages[:0]
		} else if msg.Seq > after {
			v.Messages = append(v.Messages, msg)
		}
		v.Last = msg.Seq
	}
	return v
}

// Clear starts the conversation over: it stops the process, drops queued turns and
// forgets the session, so the next turn runs on a fresh one with no seed. The transcript
// stays on disk with a clear marker; views only show what follows it. The owner messages
// claude had not read open the new chat, a stop order aside (item_539).
func (m *Manager) Clear(id string) (View, error) {
	c, err := m.get(id)
	if err != nil {
		return View{}, err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	defer m.saveUnread(c)
	unread := c.unreadOwner()
	if c.proc != nil && len(unread) > 0 {
		_ = c.proc.cmd.Process.Kill() // on a closed stdin claude would still answer them, in the old session
	}
	c.stop()
	if c.timer != nil {
		c.timer.Stop()
	}
	c.joined = nil
	c.busy, c.queue, c.chips, c.seed, c.wrapping, c.fresh = false, nil, nil, false, false, false
	c.partial.Reset()
	c.meta.SessionID = ""
	c.meta.Ctx = 0
	c.saveMeta()
	waited := c.held
	c.held = nil // their Say finds them gone and sends nothing
	c.queue = c.carry(unread, Msg{TS: m.o.Now().Format(time.RFC3339), Role: "clear"})
	for _, h := range waited {
		if i := slices.IndexFunc(c.queue, func(t turn) bool { return t.sent == h.t.sent }); i >= 0 {
			h.msg.Seq = c.queue[i].seq
		}
	}
	m.timed(c, "cleared")
	_ = m.sendQueue(c) // a failure is a note, and the messages stay queued
	return c.view(0), nil
}

// SetAccount changes the account of the next turn. A change from the account the session
// lives on stops the process; the next turn starts fresh, seeded from the transcript.
func (m *Manager) SetAccount(id, account string) error {
	c, err := m.get(id)
	if err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if account == c.want {
		return nil
	}
	c.want = account
	c.meta.Pinned = account
	c.saveMeta()
	if account != "" && account != c.meta.Account && c.meta.SessionID != "" {
		if c.busy {
			return nil // the running reply ends first, then finish moves
		}
		c.move(m.o.Now())
	}
	return nil
}

// Say adds a message and starts the turn. While one runs, the owner's message reaches claude
// at once (steer.go) and any other waits its turn.
// view is what the owner looks at in Nest (screen and picked item); it reaches the model, not the transcript.
func (m *Manager) Say(id, text, surface, view string) (Msg, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return Msg{}, errors.New("text: required")
	}
	c, err := m.get(id)
	if err != nil {
		return Msg{}, err
	}
	t := turn{text: text, surface: surface, view: oneLine(view, 200)}
	if t.owner() && m.o.OwnerBack != nil {
		t.back = m.o.OwnerBack() // before the message is delivered, so no call of its turn runs under away mode
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	defer m.saveUnread(c)
	stop := t.owner() && stopOrder.MatchString(text)
	if stop {
		m.release(c, nil) // claude reads what the owner stops before the stop
	}
	now := m.o.Now() // the owner waits from here, the live state read included
	h := &held{msg: c.add(Msg{TS: now.Format(time.RFC3339), Role: "you", Text: text, Surface: surface, Account: c.want})}
	t.seq = h.msg.Seq
	if t.back != "" {
		c.note(now, t.back)
	}
	if c.busy {
		t.late = lateBusy // also when that turn ends while the live state is read
	}
	if t.owner() {
		t.sent = c.asOf(h.msg, now)
		c.clockOn(t, c.busy)
	}
	h.t = t
	if !t.owner() || stop {
		return h.msg, m.deliver(c, h.t)
	}
	c.held = append(c.held, h)
	m.saveUnread(c)
	c.mu.Unlock()
	live := m.liveState()
	c.mu.Lock()
	if slices.Contains(c.held, h) && !c.closed { // a closed core leaves it to the next one
		h.t.live = live
		m.release(c, h)
	}
	return h.msg, h.err
}

// release sends the held messages up to last, or all of them, in the order the owner sent them. One
// whose live state is still being read goes without it. c.mu is held.
func (m *Manager) release(c *conv, last *held) {
	for len(c.held) > 0 {
		h := c.held[0]
		c.held = c.held[1:]
		h.err = m.deliver(c, h.t)
		if h == last {
			return
		}
	}
}

// deliver hands one message of the transcript to claude or to the queue. c.mu is held.
func (m *Manager) deliver(c *conv, t turn) error {
	if c.busy {
		t.late = lateBusy
		m.sayBusy(c, t)
		return nil
	}
	if m.hold {
		if !t.owner() {
			return ErrHold
		}
		c.queue = slices.Insert(c.queue, c.owners(), t) // unread.json carries it to the next core
		return nil
	}
	if n := c.owners(); n > 0 { // unread messages wait for a process: they go first
		c.queue = slices.Insert(c.queue, n, t)
		_ = m.sendQueue(c)
		return nil
	}
	if err := m.send(c, t); err != nil {
		c.note(m.o.Now(), "butler could not start: "+err.Error())
		m.timed(c, "not started")
		return err
	}
	return nil
}

// send writes one turn to the process, starting it first when needed. c.mu is held.
func (m *Manager) send(c *conv, t turn) error {
	c.sending = &t
	defer func() { c.sending = nil }()
	m.saveUnread(c)
	if c.proc == nil {
		if err := m.start(c); err != nil {
			return err
		}
	}
	if err := m.write(c, t, true); err != nil {
		c.stop()
		return err
	}
	c.busy = true
	c.last, c.joined = t, nil
	c.writeTurn(t)
	c.wrapping = t.wrap
	c.partial.Reset()
	c.chips = nil
	if c.timer != nil {
		c.timer.Stop()
	}
	return nil
}

// seedText replays the last turns into a fresh session, without the messages still to be sent.
// c.mu is held.
func (c *conv) seedText() string {
	wait := map[int]bool{}
	for _, t := range c.queue {
		wait[t.seq] = true
	}
	if c.sending != nil {
		wait[c.sending.seq] = true
	}
	for _, h := range c.held {
		wait[h.t.seq] = true
	}
	var lines []string
	for i := len(c.msgs) - 1; i >= 0 && len(lines) < 10 && c.msgs[i].Role != "clear"; i-- {
		who := map[string]string{"you": "owner", "crow": "you"}[c.msgs[i].Role]
		if who != "" && !wait[c.msgs[i].Seq] {
			lines = append(lines, who+": "+oneLine(c.msgs[i].Text, 400)+"\n")
		}
	}
	if len(lines) == 0 {
		return ""
	}
	slices.Reverse(lines)
	return "[earlier in this conversation, for context only]\n" + strings.Join(lines, "") + "[now]\n"
}

func (m *Manager) start(c *conv) error {
	if m.o.Launch == nil {
		return errors.New("butler disabled on this core")
	}
	account := c.want
	if account == "" {
		pick := m.o.Pick
		if skip := c.skipped(m.o.Now(), m.o.LimitHold); len(skip) > 0 && m.o.PickSkip != nil {
			pick = func() (string, error) { return m.o.PickSkip(skip) }
		}
		if pick == nil {
			return errors.New("no account: pick one")
		}
		a, err := pick()
		if err != nil {
			return fmt.Errorf("auto account: %w", err)
		}
		account = a
	}
	resume := c.meta.SessionID
	if account != c.meta.Account || c.meta.Gen != m.o.Gen {
		if resume != "" {
			c.seed = true
		}
		resume = ""
	}
	cmd, err := m.o.Launch(account, resume)
	if err != nil {
		return err
	}
	if cmd.Env == nil {
		cmd.Env = os.Environ()
	}
	cmd.Env = append(cmd.Env, ConvEnv+"="+c.id) // the MCP server reads it for permission asks
	if m.mode() == OwnerMode {
		cmd.Env = append(cmd.Env, TurnEnv+"="+filepath.Join(c.dir, "turn")) // the butler guard reads whose turn runs
	}
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	p := &proc{cmd: cmd, stdin: stdin, stderr: &tail{}, done: make(chan struct{})}
	cmd.Stderr = p.stderr
	if err := cmd.Start(); err != nil {
		return err
	}
	c.proc = p
	c.meta.Account = account
	c.meta.Args = cmd.Args[1:]
	c.meta.Tools = nil
	c.meta.Gen = m.o.Gen
	c.saveMeta()
	go m.read(c, p, stdout)
	return nil
}

// read follows one process's stdout until it exits.
func (m *Manager) read(c *conv, p *proc, stdout io.Reader) {
	sc := bufio.NewScanner(stdout)
	sc.Buffer(make([]byte, 64<<10), 16<<20)
	for sc.Scan() {
		var ev event
		if json.Unmarshal(sc.Bytes(), &ev) != nil {
			continue
		}
		c.mu.Lock()
		if c.proc == p {
			m.handle(c, ev)
			m.saveUnread(c)
		}
		c.mu.Unlock()
	}
	_ = p.cmd.Wait()
	close(p.done)
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.proc != p {
		return
	}
	c.proc = nil
	if c.timer != nil {
		c.timer.Stop()
	}
	if c.busy {
		c.busy = false
		c.flushPartial(m.o.Now())
		c.note(m.o.Now(), "butler stopped mid-reply: "+orDefault(p.stderr.String(), "no error output"))
		// What the owner sent and claude never read goes to a new process.
		c.wrapping, c.joined = false, nil
		c.requeueUnread(p)
		m.next(c, m.o.Now())
		m.timed(c, "died")
		m.saveUnread(c)
	}
}

type event struct {
	Type           string          `json:"type"`
	Subtype        string          `json:"subtype"`
	SessionID      string          `json:"session_id"`
	Tools          []string        `json:"tools"`
	PermissionMode string          `json:"permissionMode"`
	Event          json.RawMessage `json:"event"`
	Error          string          `json:"error"` // set on claude's own error replies (authentication_failed, ...)
	Message        struct {
		Model   string          `json:"model"`
		Content json.RawMessage `json:"content"`
		Usage   *struct {
			Input       int `json:"input_tokens"`
			CacheRead   int `json:"cache_read_input_tokens"`
			CacheCreate int `json:"cache_creation_input_tokens"`
		} `json:"usage"`
	} `json:"message"`
	Result  string `json:"result"`
	IsError bool   `json:"is_error"`
	// TerminalReason is aborted_* on the result of an interrupted turn.
	TerminalReason string `json:"terminal_reason"`
	// CommandUUID and State follow a message sent with a uuid: queued, started, completed.
	CommandUUID string            `json:"command_uuid"`
	State       string            `json:"state"`
	Tasks       []json.RawMessage `json:"tasks"`              // background_tasks_changed
	Parent      string            `json:"parent_tool_use_id"` // set on a subagent's events
}

type block struct {
	Type      string          `json:"type"`
	Text      string          `json:"text"`
	Name      string          `json:"name"`
	ID        string          `json:"id"`
	Input     json.RawMessage `json:"input"`
	ToolUseID string          `json:"tool_use_id"`
	Content   json.RawMessage `json:"content"`
	IsError   bool            `json:"is_error"`
}

// handle applies one stream-json event. c.mu is held.
func (m *Manager) handle(c *conv, ev event) {
	now := m.o.Now()
	if !c.busy && ev.Parent == "" && (ev.Type == "stream_event" || ev.Type == "assistant") {
		// A background command ended and claude opened a turn on it.
		c.busy, c.proc.auto = true, true
		writeAtomic(filepath.Join(c.dir, autoTurn), nil)
		c.partial.Reset()
		c.chips, c.joined = nil, nil
		if c.timer != nil {
			c.timer.Stop()
		}
	}
	if p := c.proc; !p.reports && len(p.unread) > 0 && ev.Parent == "" && (ev.Type == "stream_event" || ev.Type == "assistant") {
		p.unread[0].begun = true // this claude does not say what it read: its reply does
	}
	switch ev.Type {
	case "command_lifecycle":
		c.proc.reports = true
		if ev.State != "queued" {
			m.started(c, ev.CommandUUID)
		}
	case "system":
		if ev.Subtype == "background_tasks_changed" {
			c.proc.tasks = len(ev.Tasks)
			return
		}
		if ev.Subtype == "task_started" && c.proc.awaited() {
			c.proc.control("background_tasks") // the command started after the owner wrote
			return
		}
		if ev.Subtype != "init" {
			return
		}
		c.meta.SessionID = ev.SessionID
		c.meta.Tools = ev.Tools
		c.saveMeta()
		if want := m.mode(); ev.PermissionMode != "" && ev.PermissionMode != want {
			c.note(now, "butler refused: it started in permission mode "+ev.PermissionMode+", not "+want)
			c.busy = false
			c.queue = nil
			c.stop()
			m.timed(c, "error")
			return
		}
	case "stream_event":
		var se struct {
			Type  string `json:"type"`
			Delta struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"delta"`
		}
		if json.Unmarshal(ev.Event, &se) == nil && se.Type == "content_block_delta" && se.Delta.Type == "text_delta" {
			c.partial.WriteString(se.Delta.Text)
			if ev.Parent == "" && strings.TrimSpace(se.Delta.Text) != "" {
				c.firstWords(now)
			}
		}
	case "assistant":
		if ev.Error != "" || ev.Message.Model == "<synthetic>" {
			// claude's own error text, not a reply: the result event reports it once as a note.
			if ev.Error == "authentication_failed" {
				c.authFail = true
			}
			if ev.Error == "rate_limit" {
				c.limitHit = true
			}
			c.partial.Reset()
			return
		}
		if u := ev.Message.Usage; u != nil && ev.Parent == "" {
			if n := u.Input + u.CacheRead + u.CacheCreate; n > 0 {
				c.meta.Ctx = n
			}
		}
		var blocks []block
		if json.Unmarshal(ev.Message.Content, &blocks) != nil {
			return
		}
		for _, b := range blocks {
			switch b.Type {
			case "text":
				c.partial.Reset()
				if t := strings.TrimSpace(b.Text); t != "" {
					c.add(Msg{TS: now.Format(time.RFC3339), Role: "crow", Text: t, Account: c.meta.Account})
					if ev.Parent == "" {
						c.said(now)
					}
				}
			case "tool_use":
				if ev.Parent == "" {
					c.called(b)
				}
				c.add(Msg{TS: now.Format(time.RFC3339), Role: "tool", Text: toolLine(b.Name, b.Input)})
				if m.o.Acted != nil && c.last.owner() && !strings.HasPrefix(b.Name, ToolPrefix) {
					m.o.Acted(c.id, b.Name, AskText(b.Name, b.Input), c.order())
				}
			}
		}
	case "user":
		var blocks []block
		if json.Unmarshal(ev.Message.Content, &blocks) != nil {
			return
		}
		for _, b := range blocks {
			if b.Type == "tool_result" {
				c.returned(b, now)
				c.chips = append(c.chips, chipsFrom(resultText(b.Content))...)
			}
		}
	case "result":
		why := c.proc.cut
		aborted := ev.aborted(why)
		if !aborted {
			c.partial.Reset()
		}
		if !c.proc.reports && len(c.proc.unread) > 0 {
			c.proc.unread = c.proc.unread[1:] // one result per message
		}
		if ev.IsError && LimitText(ev.Result) {
			c.limitHit = true
			c.reset = LimitReset(ev.Result)
		}
		if c.limitHit {
			m.moveOnLimit(c, now)
			return
		}
		if ev.IsError && !aborted {
			c.note(now, m.errorNote(c, ev.Result, ev.Subtype))
			m.timed(c, "error")
		}
		if c.authFail {
			// Every queued turn would fail the same way, and a fresh process reads the new login.
			c.authFail = false
			c.chips = nil
			c.busy = false
			c.queue = nil
			c.stop()
			m.timed(c, "error")
			return
		}
		if len(c.chips) > 0 {
			for i := len(c.msgs) - 1; i >= 0; i-- {
				if c.msgs[i].Role == "crow" {
					c.msgs[i].Chips = dedupe(c.chips)
					c.rewrite()
					break
				}
			}
			c.chips = nil
		}
		if ev.SessionID != "" && ev.SessionID != c.meta.SessionID {
			c.meta.SessionID = ev.SessionID
		}
		c.saveMeta()
		m.finish(c, now, why, aborted)
	}
}

// LimitText reports whether a failed turn's result text is a usage limit.
func LimitText(s string) bool {
	s = strings.ToLower(s)
	return strings.Contains(s, "usage limit") || strings.Contains(s, "limit reached") ||
		(strings.Contains(s, "hit your") && strings.Contains(s, "limit"))
}

// moveOnLimit ends a turn cut by a usage limit. On an auto account the session moves: the
// account is skipped for LimitHold and the cut turn runs again on the next pick, seeded from
// the transcript. A pinned account drops its queue until the owner picks another. c.mu is held.
func (m *Manager) moveOnLimit(c *conv, now time.Time) {
	acct := orDefault(c.meta.Account, "?")
	c.limitHit, c.authFail, c.wrapping = false, false, false
	c.busy, c.chips = false, nil
	// The owner messages of the cut turn, read or not, go along with it.
	turns := append([]turn{c.last}, c.joined...)
	c.joined = nil
	if c.proc != nil {
		for _, w := range c.proc.unread {
			if !w.lead {
				turns = append(turns, w.t)
			}
		}
	}
	c.stop()
	if c.limited == nil {
		c.limited = map[string]time.Time{}
	}
	c.limited[acct] = now
	if c.resets == nil {
		c.resets = map[string]time.Time{}
	}
	c.resets[acct], c.reset = c.reset, time.Time{}
	if c.want != "" && c.want == c.meta.Account {
		c.queue = nil
		c.note(now, m.o.Name+" hit the usage limit on account "+acct+": pick another account, then resend.")
		m.timed(c, "limit")
		return
	}
	c.meta.SessionID, c.meta.Ctx = "", 0
	c.saveMeta()
	c.seed = true
	c.note(now, m.o.Name+" hit the usage limit on account "+acct+": moving to the next account.")
	c.queue = append(turns[1:], c.queue...)
	if err := m.send(c, turns[0]); err != nil {
		c.queue = slices.DeleteFunc(append(turns[:1], c.queue...), func(t turn) bool { return !t.owner() })
		c.note(now, m.o.Name+" could not move: "+err.Error())
	}
	m.timed(c, "limit")
}

// LimitReset reads the reset time a limit result names ("...limit reached|<unix seconds>").
// Zero when it names none.
func LimitReset(s string) time.Time {
	i := strings.LastIndexByte(s, '|')
	if i < 0 {
		return time.Time{}
	}
	n, err := strconv.ParseInt(strings.TrimSpace(s[i+1:]), 10, 64)
	if err != nil || n <= 0 {
		return time.Time{}
	}
	return time.Unix(n, 0)
}

// Limit is an account cut by a usage limit, still skipped.
type Limit struct {
	Account string
	At      time.Time // when the limit cut the turn
	Until   time.Time // the reset the limit named, else At plus LimitHold
}

// Limits lists the accounts of a conversation cut by a usage limit within LimitHold,
// latest first.
func (m *Manager) Limits(id string) ([]Limit, error) {
	c, err := m.get(id)
	if err != nil {
		return nil, err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	var out []Limit
	for _, a := range c.skipped(m.o.Now(), m.o.LimitHold) {
		l := Limit{Account: a, At: c.limited[a], Until: c.limited[a].Add(m.o.LimitHold)}
		if r := c.resets[a]; r.After(l.At) {
			l.Until = r
		}
		out = append(out, l)
	}
	slices.SortFunc(out, func(x, y Limit) int { return y.At.Compare(x.At) })
	return out, nil
}

// skipped lists the accounts cut by a usage limit within hold. c.mu is held.
func (c *conv) skipped(now time.Time, hold time.Duration) []string {
	var out []string
	for a, at := range c.limited {
		if now.Sub(at) < hold {
			out = append(out, a)
		} else {
			delete(c.limited, a)
			delete(c.resets, a)
		}
	}
	slices.Sort(out)
	return out
}

func (m *Manager) wrapText(ctx int) string {
	if m.o.Wrap != nil {
		return m.o.Wrap(ctx, m.o.CtxCap)
	}
	return WrapPrompt(ctx, m.o.CtxCap, m.o.Threads)
}

func (m *Manager) freshText() string {
	if m.o.Fresh != nil {
		return m.o.Fresh()
	}
	return FreshPrompt(m.o.Threads)
}

// State is what a conversation is doing now.
type State struct {
	Running bool   // a process is up
	Busy    bool   // a turn is running
	Queued  int    // turns waiting
	Account string // account of the live session
}

// State returns the conversation state.
func (m *Manager) State(id string) (State, error) {
	c, err := m.get(id)
	if err != nil {
		return State{}, err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return State{Running: c.proc != nil, Busy: c.working(), Queued: c.waiting(), Account: c.meta.Account}, nil
}

// Busy reports whether any conversation runs a turn.
func (m *Manager) Busy() bool {
	m.mu.Lock()
	cs := make([]*conv, 0, len(m.convs))
	for _, c := range m.convs {
		cs = append(cs, c)
	}
	m.mu.Unlock()
	for _, c := range cs {
		c.mu.Lock()
		b := c.working()
		c.mu.Unlock()
		if b {
			return true
		}
	}
	return false
}

// Stop ends the conversation's process when no turn or background command runs or waits and reports whether it is
// down. A running turn is never cut.
func (m *Manager) Stop(id string) (bool, error) {
	c, err := m.get(id)
	if err != nil {
		return false, err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.working() || len(c.queue) > 0 || (c.proc != nil && c.proc.tasks > 0) {
		return false, nil
	}
	if c.timer != nil {
		c.timer.Stop()
	}
	c.stop()
	return true, nil
}

// errorNote is the note for a failed turn. A login failure names the account and the command
// that signs it in again, since the owner cannot fix it from the chat. c.mu is held.
func (m *Manager) errorNote(c *conv, result, subtype string) string {
	if c.authFail || strings.HasPrefix(result, "Failed to authenticate") {
		msg := "butler login failed on account " + orDefault(c.meta.Account, "?") + ". Sign in again from a terminal"
		if m.o.LoginHint != nil && c.meta.Account != "" {
			return msg + ": `" + m.o.LoginHint(c.meta.Account) + "`, then resend."
		}
		return msg + " with `claude auth login`, then resend."
	}
	return "butler error: " + orDefault(result, subtype)
}

// arm stops the process after d without a turn. c.mu is held.
func (c *conv) arm(d time.Duration) {
	if c.timer != nil {
		c.timer.Stop()
	}
	p := c.proc
	c.timer = time.AfterFunc(d, func() {
		c.mu.Lock()
		defer c.mu.Unlock()
		if p == nil || c.proc != p || c.busy {
			return
		}
		if p.tasks > 0 {
			c.arm(d) // stopping now would kill its background commands
			return
		}
		c.stop()
	})
}

// stop ends the process. c.mu is held.
func (c *conv) stop() {
	p := c.proc
	if p == nil {
		return
	}
	c.proc = nil
	p.stdin.Close()
	go func() {
		select {
		case <-p.done:
		case <-time.After(5 * time.Second):
			_ = p.cmd.Process.Kill()
		}
	}()
}

// announcedMax bounds the announced ask ids kept in meta.
const announcedMax = 200

// Announce posts each ask not yet announced in the conversation as one "ask" message,
// once (item_415). The model gets no turn: the owner answers from the chat or the Inbox.
// It returns how many asks it posted.
func (m *Manager) Announce(id string, asks []InboxAsk) (int, error) {
	c, err := m.get(id)
	if err != nil {
		return 0, err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	seen := make(map[string]bool, len(c.meta.Announced))
	for _, a := range c.meta.Announced {
		seen[a] = true
	}
	now := m.o.Now().Format(time.RFC3339)
	n := 0
	for _, a := range asks {
		if a.ID == "" || seen[a.ID] {
			continue
		}
		seen[a.ID] = true
		a := a
		text := a.Question
		if a.Child != "" {
			text = a.Child + ": " + text
		}
		msg := Msg{TS: now, Role: "ask", Text: text, Ask: &a}
		if a.Big {
			msg.Chips = []Chip{{Label: "Open inbox", Href: "/inbox"}}
		}
		c.add(msg)
		c.meta.Announced = append(c.meta.Announced, a.ID)
		n++
	}
	if n == 0 {
		return 0, nil
	}
	if k := len(c.meta.Announced); k > announcedMax {
		c.meta.Announced = append([]string(nil), c.meta.Announced[k-announcedMax:]...)
	}
	c.saveMeta()
	return n, nil
}

// Note posts one note line in conversation id without a model turn (a child's report, item_436).
func (m *Manager) Note(id, text string) error {
	c, err := m.get(id)
	if err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.note(m.o.Now(), text)
	return nil
}

// WrapPrompt is the core turn that closes a session past the cap: the butler writes what
// is still open where the fresh session reads it.
func WrapPrompt(ctx, cap int, threads string) string {
	return fmt.Sprintf("Your context is at %dk tokens, past the %dk cap: this session ends after this turn. "+
		"Wrap now. In %s, add or update one line per thread of this conversation that is still open: "+
		"what it is, where it stands, the next step. Keep every other line as it is. "+
		"Read the file with Read and change it with the Edit tool only: Edit passes, every shell call is refused. "+
		"Write nothing else, start no work, then reply in one line: how many threads you saved.",
		ctx/1000, cap/1000, threadsFile(threads))
}

// FreshPrompt opens the session that follows a wrap.
func FreshPrompt(threads string) string {
	return "[fresh session: the last one was wrapped. Before you answer, Read " + threadsFile(threads) +
		" for what is still open, and pick up from there.]\n"
}

func threadsFile(path string) string {
	if path == "" {
		return "Open Threads.md in your notes folder"
	}
	return "`" + path + "`"
}

// Close stops every process.
func (m *Manager) Close() {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, c := range m.convs {
		c.mu.Lock()
		c.closed = true
		m.timed(c, "core stopped")
		c.stop()
		c.mu.Unlock()
	}
	if m.lock != nil {
		m.lock.Close()
	}
}

// Meta returns the conversation meta (launch args and tools, for AC5 and AC7 checks).
func (m *Manager) Meta(id string) (Meta, error) {
	c, err := m.get(id)
	if err != nil {
		return Meta{}, err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.meta, nil
}

func (c *conv) flushPartial(now time.Time) {
	if t := strings.TrimSpace(c.partial.String()); t != "" {
		c.add(Msg{TS: now.Format(time.RFC3339), Role: "crow", Text: t, Account: c.meta.Account})
	}
	c.partial.Reset()
}

func (c *conv) note(now time.Time, text string) {
	c.add(Msg{TS: now.Format(time.RFC3339), Role: "note", Text: text})
}

func (c *conv) add(msg Msg) Msg {
	msg.Seq = 1
	if n := len(c.msgs); n > 0 {
		msg.Seq = c.msgs[n-1].Seq + 1
	}
	c.msgs = append(c.msgs, msg)
	if err := os.MkdirAll(c.dir, 0o700); err == nil {
		if f, err := os.OpenFile(filepath.Join(c.dir, "messages.jsonl"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600); err == nil {
			line, _ := json.Marshal(msg)
			f.Write(append(line, '\n'))
			f.Close()
		}
	}
	return msg
}

// rewrite saves the whole transcript (after chips land on a message).
func (c *conv) rewrite() {
	var b strings.Builder
	for _, msg := range c.msgs {
		line, _ := json.Marshal(msg)
		b.Write(line)
		b.WriteByte('\n')
	}
	writeAtomic(filepath.Join(c.dir, "messages.jsonl"), []byte(b.String()))
}

func (c *conv) saveMeta() {
	if err := os.MkdirAll(c.dir, 0o700); err != nil {
		return
	}
	b, _ := json.MarshalIndent(c.meta, "", "  ")
	writeAtomic(filepath.Join(c.dir, "meta.json"), b)
}

func (c *conv) load() error {
	if b, err := os.ReadFile(filepath.Join(c.dir, "meta.json")); err == nil {
		if err := json.Unmarshal(b, &c.meta); err != nil {
			return fmt.Errorf("butler meta %s: %w", c.id, err)
		}
	}
	f, err := os.Open(filepath.Join(c.dir, "messages.jsonl"))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 64<<10), 4<<20)
	for sc.Scan() {
		var msg Msg
		if json.Unmarshal(sc.Bytes(), &msg) == nil {
			c.msgs = append(c.msgs, msg)
		}
	}
	return sc.Err()
}

func writeAtomic(path string, b []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// toolLine is the one-line summary of a tool call shown in the transcript.
func toolLine(name string, input json.RawMessage) string {
	name = strings.TrimPrefix(name, ToolPrefix)
	var in map[string]any
	_ = json.Unmarshal(input, &in)
	var parts []string
	for _, k := range []string{"section", "mission_id", "kind", "project", "goal", "run", "pid", "account"} {
		if v, ok := in[k]; ok && fmt.Sprint(v) != "" {
			parts = append(parts, oneLine(fmt.Sprint(v), 60))
		}
	}
	if len(parts) == 0 {
		return name
	}
	return name + " · " + strings.Join(parts, " · ")
}

func resultText(raw json.RawMessage) string {
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return s
	}
	var blocks []block
	if json.Unmarshal(raw, &blocks) == nil {
		var b strings.Builder
		for _, x := range blocks {
			b.WriteString(x.Text)
		}
		return b.String()
	}
	return ""
}

var (
	missionRe = regexp.MustCompile(`"mission_id"\s*:\s*"([0-9]{8}-[a-z0-9-]+)"`)
	inboxRe   = regexp.MustCompile(`"inbox"\s*:\s*true`)
)

// chipsFrom finds the links a tool result offers: a mission it created or read, and the
// inbox when an action waits on the owner.
func chipsFrom(text string) []Chip {
	var out []Chip
	for _, m := range missionRe.FindAllStringSubmatch(text, 3) {
		out = append(out, Chip{Label: "Open mission", Href: "/missions/" + m[1]})
	}
	if inboxRe.MatchString(text) {
		out = append(out, Chip{Label: "Open inbox", Href: "/inbox"})
	}
	return out
}

func dedupe(cs []Chip) []Chip {
	seen := map[string]bool{}
	var out []Chip
	for _, c := range cs {
		if !seen[c.Href] {
			seen[c.Href] = true
			out = append(out, c)
		}
	}
	return out
}

func oneLine(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	if r := []rune(s); len(r) > n {
		return string(r[:n-1]) + "…"
	}
	return s
}

func orDefault(s, d string) string {
	if strings.TrimSpace(s) == "" {
		return d
	}
	return s
}

// tail keeps the last 2 KB written to it.
type tail struct {
	mu sync.Mutex
	b  []byte
}

func (t *tail) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.b = append(t.b, p...)
	if len(t.b) > 2048 {
		t.b = t.b[len(t.b)-2048:]
	}
	return len(p), nil
}

func (t *tail) String() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return strings.TrimSpace(string(t.b))
}
