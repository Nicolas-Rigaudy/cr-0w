package butler

// Permission asks (item_253): the butler runs with a permission prompt tool on core. A
// call its settings neither allow nor deny, or a hook "ask", parks here as an open ask in
// the conversation; Nest shows it with Allow and Deny. The owner's tap, or the timeout,
// answers the process. Each outcome lands in the transcript as a note.

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
)

// AskWait is how long an ask waits on the owner before it is denied.
const AskWait = 10 * time.Minute

// ErrNoAsk is returned when the ask is answered already or never existed.
var ErrNoAsk = errors.New("no open ask with this id")

// Ask is one open permission ask.
type Ask struct {
	ID      string `json:"id"`
	Tool    string `json:"tool"`
	Text    string `json:"text"` // the exact command, file or call
	TS      string `json:"ts"`
	Expires string `json:"expires"`
	answer  chan bool
}

// Permission parks an ask in the conversation until the owner answers, the wait ends or
// ctx ends (the process went away). It returns whether the call may run and, on a deny,
// the reason for the model.
func (m *Manager) Permission(ctx context.Context, id, tool string, input json.RawMessage) (bool, string, error) {
	c, err := m.get(id)
	if err != nil {
		return false, "", err
	}
	if order, ok := m.ownerOrder(c, tool, input); ok {
		text := AskText(tool, input)
		c.mu.Lock()
		c.note(m.o.Now(), "Ran on your order: "+text)
		c.mu.Unlock()
		if m.o.Acted != nil {
			m.o.Acted(id, tool, text, order)
		}
		return true, "", nil
	}
	wait := m.o.AskWait
	if wait <= 0 {
		wait = AskWait
	}
	now := m.o.Now()
	var b [4]byte
	_, _ = rand.Read(b[:])
	a := &Ask{ID: hex.EncodeToString(b[:]), Tool: tool, Text: AskText(tool, input),
		TS: now.Format(time.RFC3339), Expires: now.Add(wait).Format(time.RFC3339), answer: make(chan bool, 1)}
	c.mu.Lock()
	if c.asks == nil {
		c.asks = map[string]*Ask{}
	}
	c.asks[a.ID] = a
	c.mu.Unlock()

	allow, why, note := false, "", ""
	t := time.NewTimer(wait)
	defer t.Stop()
	select {
	case allow = <-a.answer:
		if allow {
			note = "Allowed: " + a.Text
		} else {
			why, note = "The owner denied this in Nest.", "Denied: "+a.Text
		}
	case <-t.C:
		mins := int(wait.Round(time.Minute) / time.Minute)
		why = fmt.Sprintf("No answer from the owner in %d min: denied. Tell the owner what you wanted to run.", mins)
		note = fmt.Sprintf("No answer in %d min, denied: %s", mins, a.Text)
	case <-ctx.Done():
		why, note = "The ask was dropped.", "Ask dropped (the reply ended): "+a.Text
	}
	c.mu.Lock()
	delete(c.asks, a.ID)
	c.note(m.o.Now(), note)
	c.mu.Unlock()
	return allow, why, nil
}

// ownerSurfaces are the surfaces of turns the owner typed (Nest, phone, API). Core turns
// (wraps, notices, starts) and agent labels are not orders.
var ownerSurfaces = map[string]bool{"": true, "nest": true, "phone": true}

// ownerOrder returns the owner's message when the running turn is the owner's own and the
// order check covers the call (item_421).
func (m *Manager) ownerOrder(c *conv, tool string, input json.RawMessage) (string, bool) {
	if m.o.Order == nil {
		return "", false
	}
	c.mu.Lock()
	t := c.last
	c.mu.Unlock()
	if t.wrap || !ownerSurfaces[t.surface] || strings.TrimSpace(t.text) == "" {
		return "", false
	}
	return t.text, m.o.Order(tool, input)
}

// Answer settles an open ask.
func (m *Manager) Answer(id, ask string, allow bool) error {
	c, err := m.get(id)
	if err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	a := c.asks[ask]
	if a == nil {
		return ErrNoAsk
	}
	delete(c.asks, ask) // a second tap finds nothing
	a.answer <- allow
	return nil
}

// openAsks lists the open asks, oldest first. c.mu is held.
func (c *conv) openAsks() []Ask {
	out := make([]Ask, 0, len(c.asks))
	for _, a := range c.asks {
		out = append(out, *a)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].TS+out[i].ID < out[j].TS+out[j].ID })
	return out
}

// AskText is what the owner reads on an ask: the shell command, the file, or the call.
func AskText(tool string, input json.RawMessage) string {
	var in map[string]any
	_ = json.Unmarshal(input, &in)
	str := func(k string) string { s, _ := in[k].(string); return s }
	switch {
	case tool == "Bash" && str("command") != "":
		return str("command")
	case str("file_path") != "":
		return tool + " " + str("file_path")
	case str("notebook_path") != "":
		return tool + " " + str("notebook_path")
	}
	s := strings.TrimSpace(string(input))
	if r := []rune(s); len(r) > 400 {
		s = string(r[:399]) + "…"
	}
	if s == "" || s == "{}" || s == "null" {
		return tool
	}
	return tool + " " + s
}
