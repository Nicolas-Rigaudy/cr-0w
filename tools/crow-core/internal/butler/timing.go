package butler

// How long the owner waits (item_540): core times each owner message from its arrival to the
// first line of the reply, to the end of its last line, and to the first piece of work the reply
// started or handed over. One Timing per message goes to Options.Timed when the message is settled.

import (
	"encoding/json"
	"regexp"
	"slices"
	"time"
)

// Timing is how long one owner message waited, in milliseconds from its arrival.
type Timing struct {
	TS      string `json:"ts"` // when core received it
	Conv    string `json:"conv"`
	Seq     int    `json:"seq"` // its message in the transcript
	Surface string `json:"surface"`
	Account string `json:"account,omitempty"`
	End     string `json:"end"`                 // answered, silent, stopped, error, limit, died, cleared, not started, core stopped
	FirstMS int64  `json:"first_ms,omitempty"`  // first words of the reply
	FullMS  int64  `json:"full_ms,omitempty"`   // last text of the turn that answered it
	HandMS  int64  `json:"handed_ms,omitempty"` // first run, session or mission started, or order passed on
	Tools   int    `json:"tools"`               // look-ups and other calls after claude read it
	Late    bool   `json:"late,omitempty"`      // sent while a turn ran, or before a restart
}

// clock follows one owner message until its answer ends.
type clock struct {
	sent              *asOf // the message: a turn keeps it through queues, account moves and Clear
	surface           string
	late              bool
	first, last, hand time.Time
	tools             int
	handID            string // the call that hands work over, until its result
}

// clockOn starts timing an owner message. c.mu is held.
func (c *conv) clockOn(t turn, late bool) {
	if t.sent != nil {
		c.clocks = append(c.clocks, &clock{sent: t.sent, surface: t.surface, late: late})
	}
}

// answering lists the clocks of the messages claude has read. c.mu is held.
func (c *conv) answering() []*clock {
	if len(c.clocks) == 0 {
		return nil
	}
	wait := map[*asOf]bool{}
	for _, w := range c.unreadOwner() {
		wait[w.t.sent] = true
	}
	var out []*clock
	for _, k := range c.clocks {
		if !wait[k.sent] {
			out = append(out, k)
		}
	}
	return out
}

// firstWords marks the first words of a reply being written. c.mu is held.
func (c *conv) firstWords(now time.Time) {
	if !slices.ContainsFunc(c.clocks, func(k *clock) bool { return k.first.IsZero() }) {
		return
	}
	for _, k := range c.answering() {
		if k.first.IsZero() {
			k.first = now
		}
	}
}

// said marks a finished text of the reply. c.mu is held.
func (c *conv) said(now time.Time) {
	c.firstWords(now)
	for _, k := range c.answering() {
		k.last = now
	}
}

// called counts a tool call and notes the first one that hands work over. c.mu is held.
func (c *conv) called(b block) {
	for _, k := range c.answering() {
		k.tools++
		if k.hand.IsZero() && k.handID == "" && handsOver(b.Name, b.Input) {
			k.handID = b.ID
		}
	}
}

// returned marks the work of a call as handed over once its result is in. c.mu is held.
func (c *conv) returned(b block, now time.Time) {
	for _, k := range c.clocks {
		if k.handID == "" || k.handID != b.ToolUseID {
			continue
		}
		k.handID = ""
		if !b.IsError {
			k.hand = now
		}
	}
}

// timed reports every message that no longer waits to be read, and stops timing it. c.mu is held.
func (m *Manager) timed(c *conv, end string) {
	for _, k := range c.answering() {
		c.clocks = slices.DeleteFunc(c.clocks, func(x *clock) bool { return x == k })
		if m.o.Timed == nil {
			continue
		}
		t := Timing{TS: k.sent.at.Format(time.RFC3339Nano), Conv: c.id, Seq: k.sent.seq, Surface: k.surface,
			Account: c.meta.Account, End: end, Tools: k.tools, Late: k.late,
			FirstMS: k.since(k.first), FullMS: k.since(k.last), HandMS: k.since(k.hand)}
		if end == "answered" && k.last.IsZero() {
			t.End = "silent"
		}
		m.o.Timed(t)
	}
}

// since is a moment in milliseconds after the message arrived, 0 when it never came.
func (k *clock) since(at time.Time) int64 {
	if at.IsZero() {
		return 0
	}
	return max(1, at.Sub(k.sent.at).Milliseconds())
}

var handTools = []string{"dispatch_run", "session_new", "mission_new", "child_send", "supervisor_order"}

var handShell = regexp.MustCompile(`\bcrow\s+(dispatch|handoff|term|mission\s+new)\b`)

// handsOver reports a call that starts work elsewhere or passes it on.
func handsOver(name string, input json.RawMessage) bool {
	if name == "Bash" {
		var in struct {
			Command string `json:"command"`
		}
		return json.Unmarshal(input, &in) == nil && handShell.MatchString(in.Command)
	}
	return slices.ContainsFunc(handTools, func(t string) bool { return name == ToolPrefix+t })
}
