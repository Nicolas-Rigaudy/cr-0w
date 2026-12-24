package butler

// The owner is never kept waiting on a running turn. A message sent during an owner turn goes
// to the process at once and the command it waits on moves to the background: claude reads the
// message right there, or opens a turn on it when the running one ends. A message sent during a core turn cuts that turn, which runs again
// after the owner's. Interrupt is the owner's Stop.

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// CutWait is how long an interrupted turn may take to end before its process is stopped.
const CutWait = 10 * time.Second

// maxTries bounds how often a message is sent again by itself after its process died unread.
// Past it the message stays queued and goes with the next one.
const maxTries = 2

// cut says why a running turn is being interrupted.
type cut int

const (
	noCut    cut = iota
	cutOwner     // the owner's message goes first; the core turn runs again after it
	cutStop      // the owner pressed Stop
)

// written is a message on the process's stdin that claude has not read yet.
type written struct {
	uuid string
	t    turn
	lead bool // opens a turn; the others join the running one

	begun bool // claude replies to it without having reported the read
}

// newUUID is a random v4 UUID: claude reports a message's progress under it.
func newUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6], b[8] = b[6]&0x0f|0x40, b[8]&0x3f|0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:])
}

// stillOpen precedes an owner message that joins a running turn: the persona rule alone lost a whole
// numbered list in 1 live round of 12 (item_544).
const stillOpen = "(core: every ask you had not answered yet is still open. Unless this message changes them, " +
	"answer it, then finish the earlier asks in their order; what you cannot finish goes in the Still open lines at the end.)\n"

// write puts one message on the process's stdin. c.mu is held.
func (m *Manager) write(c *conv, t turn, lead bool) error {
	text := t.text
	if t.again {
		text = "(sent again: the owner's message cut this turn. Do not repeat what you already did.)\n" + text
	}
	if !lead && t.owner() && !stopOrder.MatchString(t.text) {
		text = stillOpen + text
	}
	if t.sent != nil && t.late != onTime {
		text = c.asOfLine(t.sent, t.late, m.o.Now()) + text // after the surface tag, which readers expect first
	}
	if tag := t.surface; tag != "" {
		if t.view != "" {
			tag += " · " + t.view
		}
		text = "[" + tag + "] " + text
	}
	if t.back != "" {
		text += "\n\n[core] away mode ended, the owner already sees this report:\n" + t.back
	}
	if t.live != "" {
		text += "\n\n" + t.live
	}
	if c.seed {
		text = c.seedText() + text
		c.seed = false
	}
	if c.fresh {
		text = m.freshText() + text
		c.fresh = false
	}
	w := written{uuid: newUUID(), t: t, lead: lead}
	line, _ := json.Marshal(map[string]any{"type": "user", "uuid": w.uuid,
		"message": map[string]any{"role": "user", "content": text}})
	c.proc.unread = append(c.proc.unread, w)
	c.sending = nil
	m.saveUnread(c) // before the write: a crash in between sends it again
	if _, err := c.proc.stdin.Write(append(line, '\n')); err != nil {
		c.proc.unread = c.proc.unread[:len(c.proc.unread)-1]
		return err
	}
	return nil
}

// sayBusy routes a message that arrives while a turn runs. c.mu is held.
func (m *Manager) sayBusy(c *conv, t turn) {
	if !t.owner() {
		c.queue = append(c.queue, t)
		return
	}
	p := c.proc
	waiting := slices.ContainsFunc(c.queue, turn.owner)
	if p != nil && c.last.owner() && !c.wrapping && p.cut == noCut && !waiting && m.write(c, t, false) == nil {
		p.control("background_tasks")
		c.setAside()
		return
	}
	if !m.o.OwnerFirst {
		c.queue = append(c.queue, t)
		return
	}
	c.queue = slices.Insert(c.queue, c.owners(), t)
	if !c.last.owner() || c.wrapping {
		m.interrupt(c, cutOwner)
	}
}

// owners counts the owner's turns at the head of the queue. c.mu is held.
func (c *conv) owners() int {
	n := 0
	for n < len(c.queue) && c.queue[n].owner() {
		n++
	}
	return n
}

// setAside frees the asks the turn waits on, so claude reads the owner's message now. It
// allows nothing. c.mu is held.
func (c *conv) setAside() {
	for id, a := range c.asks {
		delete(c.asks, id)
		a.answer <- reply{aside: true}
	}
}

// started notes that claude read a message. c.mu is held.
func (m *Manager) started(c *conv, uuid string) {
	p := c.proc
	i := slices.IndexFunc(p.unread, func(w written) bool { return w.uuid == uuid })
	if i < 0 {
		return
	}
	w := p.unread[i]
	p.unread = slices.Delete(p.unread, i, i+1)
	if w.lead || p.between {
		c.last, c.joined = w.t, nil
	} else {
		c.joined = append(c.joined, w.t)
	}
	p.between, p.auto = false, false
	if p.cut != noCut && !p.cutSent {
		m.sendCut(c)
	}
}

// order is the owner's newest message in the running turn. c.mu is held.
func (c *conv) order() string {
	if n := len(c.joined); n > 0 {
		return c.joined[n-1].text
	}
	return c.last.text
}

// Interrupt stops the running turn at once, as Escape does in a terminal. Messages already
// sent still get their answer. A message whose live state is still being read is sent first, so
// the stop reaches it. It does nothing when no turn runs.
func (m *Manager) Interrupt(id string) (View, error) {
	c, err := m.get(id)
	if err != nil {
		return View{}, err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	defer m.saveUnread(c)
	m.release(c, nil)
	if c.busy {
		m.interrupt(c, cutStop)
	}
	return c.view(c.lastSeq()), nil
}

func (c *conv) lastSeq() int {
	if n := len(c.msgs); n > 0 {
		return c.msgs[n-1].Seq
	}
	return 0
}

// interrupt asks claude to end the running turn. c.mu is held.
func (m *Manager) interrupt(c *conv, why cut) {
	p := c.proc
	if p == nil {
		return
	}
	first := p.cut == noCut
	p.cut = max(p.cut, why)
	if !first {
		return
	}
	// claude ignores an interrupt before the turn's message is read: started sends it then.
	if !slices.ContainsFunc(p.unread, func(w written) bool { return w.lead }) {
		m.sendCut(c)
	}
	wait := m.o.CutWait
	time.AfterFunc(wait, func() {
		c.mu.Lock()
		defer c.mu.Unlock()
		if c.proc != p || p.cut == noCut {
			return
		}
		why := p.cut
		c.requeueUnread(p)
		c.stop()
		m.finish(c, m.o.Now(), why, true)
		m.saveUnread(c)
	})
}

// sendCut writes the interrupt. A failed write is left to the wait in interrupt. c.mu is held.
func (m *Manager) sendCut(c *conv) {
	c.proc.cutSent = true
	c.proc.control("interrupt")
}

// control asks the running claude for something outside the conversation. "background_tasks"
// moves the command it waits on to the background, where it goes on and reports at its end:
// that is the tool boundary where claude reads the owner's message. It does nothing when no
// command runs. The conv's mu is held.
func (p *proc) control(subtype string) {
	line, _ := json.Marshal(map[string]any{"type": "control_request", "request_id": newUUID(),
		"request": map[string]any{"subtype": subtype}})
	_, _ = p.stdin.Write(append(line, '\n'))
}

// awaited reports an owner's message claude has not read in the running turn. The conv's mu is held.
func (p *proc) awaited() bool {
	return slices.ContainsFunc(p.unread, func(w written) bool { return !w.lead && w.t.owner() })
}

// requeueUnread puts the messages p never read back at the head of the queue; next bounds how
// often they are sent. The one that opened the turn is left out, its failure is already a note,
// unless it was resent after a restart or a Clear and the owner did not press Stop on it.
// c.mu is held.
func (c *conv) requeueUnread(p *proc) {
	var back []turn
	for _, w := range p.unread {
		resent := w.t.late == lateRestart || w.t.late == lateNewChat
		if w.lead && (!resent || w.begun || p.cut == cutStop) {
			continue
		}
		w.t.tries++
		back = append(back, w.t)
	}
	p.unread = nil
	c.queue = append(back, c.queue...)
}

// finish closes a turn: it keeps what was written, then wraps, sends the next queued turn or
// goes idle. c.mu is held.
func (m *Manager) finish(c *conv, now time.Time, why cut, aborted bool) {
	wrapped := c.wrapping && !aborted
	c.wrapping = false
	if aborted {
		c.flushPartial(now)
		if why == cutOwner {
			if t := c.last; !t.owner() && !t.wrap && (c.proc == nil || !c.proc.auto) {
				t.again = true
				c.queue = slices.Insert(c.queue, c.owners(), t)
			}
		} else {
			c.note(now, "Stopped.")
		}
		m.timed(c, "stopped")
	}
	m.timed(c, "answered")
	c.partial.Reset()
	c.chips, c.joined = nil, nil
	if p := c.proc; p != nil {
		p.cut, p.cutSent, p.auto = noCut, false, false
		if len(p.unread) > 0 { // claude opens the next turn on them by itself
			p.between = true
			if !p.reports {
				c.last = p.unread[0].t
			}
			return
		}
	}
	c.busy = false
	if c.want != "" && c.want != c.meta.Account && c.meta.SessionID != "" {
		c.move(now)
	}
	tasks := 0
	if c.proc != nil {
		tasks = c.proc.tasks
	}
	over := c.meta.Ctx > m.o.CtxCap
	if tasks > 0 && c.meta.Ctx < m.o.CtxCap*3/2 {
		over = false // a wrap ends the process and its background commands: their end opens a turn, wrap then
	}
	if wrapped {
		// The wrap is written: the next turn opens a fresh session that reads it.
		c.stop()
		c.meta.SessionID, c.meta.Ctx = "", 0
		c.saveMeta()
		c.seed, c.fresh = true, true
		c.add(Msg{TS: now.Format(time.RFC3339), Role: "fresh", Text: "Fresh start: the " + m.o.Name + " wrapped its last session."})
	} else if over && why != cutStop && len(c.held) == 0 && !slices.ContainsFunc(c.queue, turn.owner) {
		c.note(now, fmt.Sprintf("Context at %dk, past the %dk cap: the %s wraps and starts fresh.", c.meta.Ctx/1000, m.o.CtxCap/1000, m.o.Name))
		c.queue = append([]turn{{text: m.wrapText(c.meta.Ctx), surface: "core", view: "wrap", wrap: true}}, c.queue...)
	}
	if m.next(c, now) {
		return
	}
	c.arm(m.o.Idle)
}

// next sends the first queued turn and reports whether it tried one. A turn that cannot be sent
// stays queued, and so does one whose processes died unread more than maxTries times.
// c.mu is held.
func (m *Manager) next(c *conv, now time.Time) bool {
	if len(c.queue) == 0 {
		return false
	}
	t := c.queue[0]
	if c.proc == nil && t.tries > maxTries {
		c.note(now, m.o.Name+" keeps stopping before it reads your messages. They go with the next one.")
		return false
	}
	c.queue = c.queue[1:]
	if err := m.send(c, t); err != nil {
		if !t.wrap { // finish queues a new wrap while the context is over the cap
			c.queue = slices.Insert(c.queue, 0, t)
		}
		c.note(now, m.o.Name+" could not continue: "+err.Error())
	}
	return true
}

// move leaves the session for the account the owner picked. c.mu is held.
func (c *conv) move(now time.Time) {
	c.stop()
	c.meta.SessionID, c.meta.Ctx = "", 0
	c.saveMeta()
	c.seed = true
	c.note(now, "account changed to "+c.want+": next reply on a fresh session")
}

// autoTurn marks a turn no message opened: the turn file still names the one before it.
const autoTurn = "turn-auto"

// writeTurn tells the guard whose turn runs. c.mu is held.
func (c *conv) writeTurn(t turn) {
	who := "other"
	switch {
	case t.wrap:
		who = "wrap" // the guard lets it write the threads file (item_541)
	case t.owner():
		who = "owner"
	}
	os.Remove(filepath.Join(c.dir, autoTurn)) //nolint:errcheck // none on most turns
	writeAtomic(filepath.Join(c.dir, "turn"), []byte(who))
}

// aborted reports a turn ended by an interrupt.
func (ev event) aborted(why cut) bool {
	return strings.HasPrefix(ev.TerminalReason, "aborted") || (why != noCut && ev.IsError)
}
