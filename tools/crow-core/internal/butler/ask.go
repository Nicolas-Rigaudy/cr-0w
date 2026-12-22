package butler

// Permission asks (item_253): the butler runs with a permission prompt tool on core. A
// call its settings neither allow nor deny, or a hook "ask", parks here as an open ask in
// the conversation; Nest shows it with Allow and Deny. The owner's tap, or the timeout,
// answers the process. Each outcome lands in the transcript as a note.
//
// AskUserQuestion parks as a question ask instead (item_474): Nest shows the option cards
// sessions use (item_193), and the answers go back as allow with updatedInput = the call's
// input plus "answers" (question text -> picked labels), the shape Claude Code reads.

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

// ErrAnswers is returned when answers do not fit the ask: a question ask takes answers,
// a permission ask takes Allow or Deny.
var ErrAnswers = errors.New("answers do not fit this ask")

// AskTool is the tool whose permission asks are questions for the owner.
const AskTool = "AskUserQuestion"

// Question is one AskUserQuestion question, as the call sent it.
type Question struct {
	Header      string   `json:"header"`
	Question    string   `json:"question"`
	MultiSelect bool     `json:"multiSelect"`
	Options     []Option `json:"options"`
}

// Option is one choice of a Question.
type Option struct {
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
}

// reply is the owner's answer to an ask: allow or deny, and on a question ask the input
// the call runs with.
type reply struct {
	allow bool
	input json.RawMessage
	note  string
	aside bool // the owner wrote a message instead of answering
}

// Ask is one open permission ask.
type Ask struct {
	ID      string `json:"id"`
	Tool    string `json:"tool"`
	Text    string `json:"text"` // the exact command, file or call
	TS      string `json:"ts"`
	Expires string `json:"expires"`
	// Questions is set on an AskUserQuestion ask: Nest answers it with the option cards.
	Questions []Question `json:"questions,omitempty"`
	input     json.RawMessage
	answer    chan reply
}

// Permission parks an ask in the conversation until the owner answers, the wait ends or
// ctx ends (the process went away). It returns whether the call may run, on a deny the
// reason for the model, and on an answered question ask the input the call runs with.
func (m *Manager) Permission(ctx context.Context, id, tool string, input json.RawMessage) (bool, string, json.RawMessage, error) {
	c, err := m.get(id)
	if err != nil {
		return false, "", nil, err
	}
	wait := m.o.AskWait
	if wait <= 0 {
		wait = AskWait
	}
	now := m.o.Now()
	var b [4]byte
	_, _ = rand.Read(b[:])
	a := &Ask{ID: hex.EncodeToString(b[:]), Tool: tool, Text: AskText(tool, input),
		TS: now.Format(time.RFC3339), Expires: now.Add(wait).Format(time.RFC3339), input: input, answer: make(chan reply, 1)}
	if tool == AskTool {
		if a.Questions = questionsOf(input); len(a.Questions) == 0 {
			// Allow without answers is the "did not answer" bug: refuse at once instead.
			c.mu.Lock()
			c.note(now, "Questions Nest could not show: "+a.Text)
			c.mu.Unlock()
			return false, "Nest could not show these questions. Ask them again in plain text in your reply.", nil, nil
		}
	}
	q := len(a.Questions) > 0
	c.mu.Lock()
	if c.asks == nil {
		c.asks = map[string]*Ask{}
	}
	c.asks[a.ID] = a
	c.mu.Unlock()

	allow, why, note := false, "", ""
	var out json.RawMessage
	t := time.NewTimer(wait)
	defer t.Stop()
	answered := func(r reply) {
		allow, out, why = r.allow, r.input, ""
		switch {
		case r.aside:
			why = "The owner wrote a message instead of answering: read it first. This is no Allow and no refusal. Ask again if the call is still needed."
			note = "Set aside, you wrote instead: " + a.Text
		case allow && q:
			note = "Answered: " + r.note
		case allow:
			note = "Allowed: " + a.Text
		case q:
			why, note = "The owner dismissed the questions in Nest. If you still need the answer, ask again in plain text in your reply.", "Questions dismissed: "+a.Text
		default:
			why, note = "The owner denied this in Nest.", "Denied: "+a.Text
		}
	}
	select {
	case r := <-a.answer:
		answered(r)
	case <-t.C:
		mins := int(wait.Round(time.Minute) / time.Minute)
		if q {
			why = fmt.Sprintf("No answer from the owner in %d min. Ask again in plain text in your reply.", mins)
			note = fmt.Sprintf("No answer in %d min to: %s", mins, a.Text)
		} else {
			why = fmt.Sprintf("No answer from the owner in %d min: denied. Tell the owner what you wanted to run.", mins)
			note = fmt.Sprintf("No answer in %d min, denied: %s", mins, a.Text)
		}
	case <-ctx.Done():
		why, note = "The ask was dropped.", "Ask dropped (the reply ended): "+a.Text
	}
	c.mu.Lock()
	delete(c.asks, a.ID)
	// An answer that landed while the timer fired wins over the expiry.
	select {
	case r := <-a.answer:
		answered(r)
	default:
	}
	c.note(m.o.Now(), note)
	c.mu.Unlock()
	return allow, why, out, nil
}

// ownerSurfaces are the surfaces of turns the owner typed (Nest, phone, API). Core turns
// (wraps, notices, starts) and agent labels are not orders.
var ownerSurfaces = map[string]bool{"": true, "nest": true, "phone": true}

// owner tells whether the owner typed this turn (item_421).
func (t turn) owner() bool {
	return !t.wrap && ownerSurfaces[t.surface] && strings.TrimSpace(t.text) != ""
}

// mode is the permission mode the process must start in.
func (m *Manager) mode() string {
	if m.o.Mode != "" {
		return m.o.Mode
	}
	return PermissionMode
}

// Answer settles an open ask with Allow or Deny. A question ask takes Deny only (Cancel):
// its Allow comes with answers (AnswerQuestions).
func (m *Manager) Answer(id, ask string, allow bool) error {
	return m.settle(id, ask, func(a *Ask) (reply, error) {
		if allow && len(a.Questions) > 0 {
			return reply{}, fmt.Errorf("%w: a question ask takes answers", ErrAnswers)
		}
		return reply{allow: allow}, nil
	})
}

// AnswerQuestions settles a question ask with the owner's answers: one entry per question,
// a list of 0-based option indexes or {"other": text, "options": [...]}, the format Nest
// sends for session prompts (item_193).
func (m *Manager) AnswerQuestions(id, ask string, answers json.RawMessage) error {
	return m.settle(id, ask, func(a *Ask) (reply, error) {
		if len(a.Questions) == 0 {
			return reply{}, fmt.Errorf("%w: a permission ask takes allow or deny", ErrAnswers)
		}
		got, summary, err := answerLabels(a.Questions, answers)
		if err != nil {
			return reply{}, err
		}
		in, err := withAnswers(a.input, got)
		if err != nil {
			return reply{}, err
		}
		return reply{allow: true, input: in, note: summary}, nil
	})
}

// settle answers an open ask with what pick returns; a pick error leaves the ask open.
func (m *Manager) settle(id, ask string, pick func(*Ask) (reply, error)) error {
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
	r, err := pick(a)
	if err != nil {
		return err
	}
	delete(c.asks, ask) // a second tap finds nothing
	a.answer <- r
	return nil
}

// questionsOf reads the questions of an AskUserQuestion input; nil when it has none.
func questionsOf(input json.RawMessage) []Question {
	var in struct {
		Questions []Question `json:"questions"`
	}
	if json.Unmarshal(input, &in) != nil {
		return nil
	}
	out := in.Questions[:0]
	for _, q := range in.Questions {
		if strings.TrimSpace(q.Question) != "" && len(q.Options) > 0 {
			out = append(out, q)
		}
	}
	if len(out) == 0 || len(out) != len(in.Questions) {
		return nil
	}
	return out
}

// answerLabels checks answers against the questions and returns, per question text, the
// picked labels (and Other text) joined with ", ", plus a one-line summary for the note.
func answerLabels(qs []Question, answers json.RawMessage) (map[string]string, string, error) {
	var list []json.RawMessage
	if json.Unmarshal(answers, &list) != nil || len(list) != len(qs) {
		return nil, "", fmt.Errorf("%w: one answer per question (%d)", ErrAnswers, len(qs))
	}
	got := make(map[string]string, len(qs))
	parts := make([]string, 0, len(qs))
	for i, q := range qs {
		var picks []int
		var other string
		if json.Unmarshal(list[i], &picks) != nil {
			var o struct {
				Other   *string `json:"other"`
				Options []int   `json:"options"`
			}
			if json.Unmarshal(list[i], &o) != nil || o.Other == nil || strings.TrimSpace(*o.Other) == "" {
				return nil, "", fmt.Errorf("%w: question %d: option indexes or other text", ErrAnswers, i+1)
			}
			picks, other = o.Options, strings.TrimSpace(*o.Other)
		}
		seen := map[int]bool{}
		for _, k := range picks {
			if k < 0 || k >= len(q.Options) || seen[k] {
				return nil, "", fmt.Errorf("%w: question %d: option indexes 0..%d", ErrAnswers, i+1, len(q.Options)-1)
			}
			seen[k] = true
		}
		switch {
		case q.MultiSelect && len(picks) == 0 && other == "":
			return nil, "", fmt.Errorf("%w: question %d: pick at least one option", ErrAnswers, i+1)
		case !q.MultiSelect && len(picks)+min(len(other), 1) != 1:
			return nil, "", fmt.Errorf("%w: question %d: single select takes one option or other", ErrAnswers, i+1)
		}
		sort.Ints(picks)
		labels := make([]string, 0, len(picks)+1)
		for _, k := range picks {
			labels = append(labels, q.Options[k].Label)
		}
		if other != "" {
			labels = append(labels, other)
		}
		got[q.Question] = strings.Join(labels, ", ")
		name := q.Header
		if name == "" {
			name = q.Question
		}
		parts = append(parts, name+" → "+got[q.Question])
	}
	return got, strings.Join(parts, "; "), nil
}

// withAnswers is the call's input with "answers" set.
func withAnswers(input json.RawMessage, answers map[string]string) (json.RawMessage, error) {
	in := map[string]json.RawMessage{}
	if err := json.Unmarshal(input, &in); err != nil {
		return nil, fmt.Errorf("%w: input is not an object", ErrAnswers)
	}
	b, _ := json.Marshal(answers)
	in["answers"] = b
	out, err := json.Marshal(in)
	return out, err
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
	if tool == AskTool {
		if qs := questionsOf(input); len(qs) > 0 {
			t := make([]string, len(qs))
			for i, q := range qs {
				t[i] = q.Question
			}
			return strings.Join(t, " / ")
		}
	}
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
