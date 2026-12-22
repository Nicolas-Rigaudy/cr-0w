package butler

// A core restart waits for the running turns (item_542). It asks for a hold: TryHold gives it only
// when nothing runs, and no turn starts from then on. An owner message sent under the hold stays in
// unread.json, and the next core sends it (item_539).

import (
	"errors"
	"fmt"
	"maps"
	"slices"
)

// ErrHold refuses a turn that is not the owner's while core restarts.
var ErrHold = errors.New("core is restarting, send it again in a moment")

// lockAll locks the manager and every conversation, in the order Close does.
func (m *Manager) lockAll() (unlock func()) {
	m.mu.Lock()
	for _, c := range m.convs {
		c.mu.Lock()
	}
	return func() {
		for _, c := range m.convs {
			c.mu.Unlock()
		}
		m.mu.Unlock()
	}
}

// Work names what a stop of core would cut, one line each: running turns and background commands.
func (m *Manager) Work() []string {
	defer m.lockAll()()
	var out []string
	for _, c := range m.convs {
		out = append(out, m.work(c)...)
	}
	return out
}

// work is Work for one conversation. c.mu is held.
func (m *Manager) work(c *conv) []string {
	var out []string
	if c.working() {
		what := oneLine(c.last.text, 60)
		if !c.busy {
			what = oneLine(c.held[0].t.text, 60) // it opens the turn
		}
		out = append(out, fmt.Sprintf("%s turn on %q", m.o.Name, what))
	}
	if c.proc != nil && c.proc.tasks > 0 {
		out = append(out, fmt.Sprintf("%s background commands: %d", m.o.Name, c.proc.tasks))
	}
	return out
}

// TryHold stops new turns and reports true when nothing runs, else it changes nothing.
func (m *Manager) TryHold() bool {
	defer m.lockAll()()
	for _, c := range m.convs {
		if len(m.work(c)) > 0 {
			return false
		}
	}
	m.hold = true
	return true
}

// Release lifts the hold and sends the messages that waited behind it.
func (m *Manager) Release() {
	unlock := m.lockAll()
	held, cs := m.hold, slices.Collect(maps.Values(m.convs))
	m.hold = false
	unlock()
	if !held {
		return
	}
	for _, c := range cs { // one at a time: a start can take seconds
		c.mu.Lock()
		if !c.busy && !c.closed {
			_ = m.sendQueue(c) // a failure is a note, and the messages stay queued
			m.saveUnread(c)
		}
		c.mu.Unlock()
	}
}
