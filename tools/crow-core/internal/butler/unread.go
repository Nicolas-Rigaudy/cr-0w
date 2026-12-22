package butler

// The owner messages claude has not read are kept in <conv>/unread.json, so a core restart sends
// them again and Clear hands them to the new chat. The file is written before a message goes to
// the process. A crash can leave there a message claude did read: Resume checks claude's own
// record of the session (Options.Delivered) before it sends one twice.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"syscall"
	"time"
)

// UnreadName is the file of unread owner messages in a conversation folder.
const UnreadName = "unread.json"

// late says why a message reaches claude after the owner sent it.
type late int

const (
	onTime      late = iota
	lateBusy         // sent while a turn ran
	lateRestart      // unread when the core stopped
	lateNewChat      // unread when the owner pressed Clear
)

// unreadMsg is one owner message in unread.json.
type unreadMsg struct {
	Seq     int       `json:"seq"`
	At      time.Time `json:"at"`
	Text    string    `json:"text"`
	Surface string    `json:"surface,omitempty"`
	View    string    `json:"view,omitempty"`
	Read    string    `json:"read,omitempty"`    // asOf.read
	Partial string    `json:"partial,omitempty"` // asOf.partial
	UUID    string    `json:"uuid,omitempty"`    // set once the message went to a process
}

// stopOrder matches a message that only asks to stop: "/stop" as Nest reads it, or the bare word.
var stopOrder = regexp.MustCompile(`(?i)^\s*/?stop[\s.!]*$`)

// unreadOwner lists the owner messages claude has not read, oldest first. c.mu is held.
func (c *conv) unreadOwner() []written {
	var out []written
	add := func(w written) {
		if w.t.owner() && !w.begun {
			out = append(out, w)
		}
	}
	if c.proc != nil {
		for _, w := range c.proc.unread {
			add(w)
		}
	}
	if c.sending != nil {
		add(written{t: *c.sending})
	}
	for _, t := range c.queue {
		add(written{t: t})
	}
	for _, h := range c.held {
		add(written{t: h.t})
	}
	return out
}

// saveUnread writes unread.json when it changed. Only the manager that ran Resume keeps the
// file: a second core on the same folder never touches it. c.mu is held.
func (m *Manager) saveUnread(c *conv) {
	if m.lock == nil || c.closed {
		return
	}
	var b []byte
	if ws := c.unreadOwner(); len(ws) > 0 {
		list := make([]unreadMsg, len(ws))
		for i, w := range ws {
			u := unreadMsg{Seq: w.t.seq, Text: w.t.text, Surface: w.t.surface, View: w.t.view, UUID: w.uuid}
			if a := w.t.sent; a != nil {
				u.At, u.Read, u.Partial = a.at, a.read, a.partial
			}
			list[i] = u
		}
		b, _ = json.Marshal(list)
	}
	if bytes.Equal(b, c.unreadDisk) {
		return
	}
	path := filepath.Join(c.dir, UnreadName)
	var err error
	if b == nil {
		if err = os.Remove(path); errors.Is(err, os.ErrNotExist) {
			err = nil
		}
	} else {
		err = writeAtomic(path, b)
	}
	if err != nil {
		if !c.unreadErr { // every event tries again: one line until a write works
			log.Printf("%s: unread messages not saved: %v", m.o.Name, err)
		}
		c.unreadErr = true
		return
	}
	c.unreadDisk, c.unreadErr = b, false
}

// Resume queues the owner messages the last core left unread, then sends them in the background.
// Call it once, before the first Say. It fails when another core keeps the same folder.
func (m *Manager) Resume() error {
	f, err := os.OpenFile(filepath.Join(m.o.Dir, "unread.lock"), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		f.Close()
		return fmt.Errorf("another core keeps the unread messages of %s: %w", m.o.Dir, err)
	}
	m.lock = f
	paths, _ := filepath.Glob(filepath.Join(m.o.Dir, "*", UnreadName))
	var errs []error
	for _, p := range paths {
		c, err := m.get(filepath.Base(filepath.Dir(p)))
		if err == nil {
			err = m.restore(c, p)
		}
		if err != nil {
			errs = append(errs, fmt.Errorf("%s: %w", p, err))
			continue
		}
		go func() {
			c.mu.Lock()
			defer c.mu.Unlock()
			defer m.saveUnread(c)
			if !c.busy && !c.closed {
				_ = m.sendQueue(c) // a failure is a note, and the messages stay queued
			}
		}()
	}
	return errors.Join(errs...)
}

// restore reads unread.json into the queue, without the messages claude did read and the stop
// orders: the turn they were for is gone.
func (m *Manager) restore(c *conv, path string) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var list []unreadMsg
	if err := json.Unmarshal(b, &list); err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	defer m.saveUnread(c)
	c.unreadDisk = b
	var handed []string
	for _, u := range list {
		if u.UUID != "" {
			handed = append(handed, u.UUID)
		}
	}
	var read map[string]bool
	if len(handed) > 0 && c.meta.SessionID != "" && m.o.Delivered != nil {
		read = m.o.Delivered(c.meta.Account, c.meta.SessionID, handed)
	}
	for _, u := range list {
		if !read[u.UUID] && !stopOrder.MatchString(u.Text) {
			t := turn{text: u.Text, surface: u.Surface, view: u.View, seq: u.Seq, late: lateRestart,
				sent: &asOf{at: u.At, seq: u.Seq, read: u.Read, partial: u.Partial}}
			c.queue = append(c.queue, t)
			c.clockOn(t, true)
		}
	}
	return nil
}

// sendQueue starts a turn on the first queued message and hands claude the owner messages behind
// it. When no process starts, the queue stays for the next message. c.mu is held, no turn runs.
func (m *Manager) sendQueue(c *conv) error {
	if len(c.queue) == 0 || m.hold {
		return nil
	}
	t := c.queue[0]
	c.queue = c.queue[1:] // out of the queue first: unread.json never lists a message twice
	if err := m.send(c, t); err != nil {
		c.queue = slices.Insert(c.queue, 0, t)
		c.note(m.o.Now(), m.o.Name+" could not start: "+err.Error()+". Your unread messages go with the next one.")
		return err
	}
	for len(c.queue) > 0 && c.queue[0].owner() {
		t := c.queue[0]
		c.queue = c.queue[1:]
		if m.write(c, t, false) != nil {
			c.queue = slices.Insert(c.queue, 0, t)
			break
		}
	}
	return nil
}

// carry moves the unread owner messages past the clear marker, a stop order aside, and returns
// their turns. c.mu is held.
func (c *conv) carry(ws []written, clear Msg) []turn {
	var turns []turn
	for _, w := range ws {
		if !stopOrder.MatchString(w.t.text) {
			turns = append(turns, w.t)
		}
	}
	if len(turns) == 0 {
		c.add(clear)
		return nil
	}
	clear.Seq = c.lastSeq() + 1
	moved := make([]Msg, len(turns))
	for i := range turns {
		t := &turns[i]
		msg := Msg{Role: "you", TS: clear.TS, Text: t.text, Surface: t.surface}
		if j := slices.IndexFunc(c.msgs, func(x Msg) bool { return x.Seq == t.seq }); j >= 0 {
			msg = c.msgs[j]
			c.msgs = slices.Delete(c.msgs, j, j+1)
		}
		msg.Seq = clear.Seq + 1 + i
		t.seq, t.late, t.tries = msg.Seq, lateNewChat, 0
		moved[i] = msg
	}
	c.msgs = append(append(c.msgs, clear), moved...)
	c.rewrite()
	return turns
}
