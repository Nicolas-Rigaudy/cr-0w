package queue

import (
	"cmp"
	"errors"
	"slices"
	"strings"
	"time"
)

// The AFK batch (item_297) is the tonight entries of the queue: starts, which the tick hands
// over once not_before has passed, and job files, which the AFK orchestrator starts.

// Refusals of the batch calls.
var (
	ErrNotStart     = errors.New("only a start can be edited")
	ErrRefPrompt    = errors.New("a Logics item writes its own prompt")
	ErrEmptyPrompt  = errors.New("prompt: empty")
	ErrBatchChanged = errors.New("the order must name each batch entry once: read the batch again")
	ErrBatchOrder   = errors.New("an auto entry cannot go before a manual one")
	ErrBatchEmpty   = errors.New("no batch entry to start")
	ErrClock        = errors.New("at must be HH:MM")
)

// Edit is what a caller changes on a queued start. A nil field stays as it is.
type Edit struct {
	Title   *string `json:"title,omitempty"`
	Prompt  *string `json:"prompt,omitempty"`
	Account *string `json:"account,omitempty"` // empty: the account policy picks
}

func (e Entry) inBatch() bool {
	return e.When == Tonight && (e.Type == TypeStart || e.Type == TypeJob)
}

// Batch is the AFK batch in start order.
func (s Store) Batch() ([]Entry, error) {
	all, err := s.List()
	return slices.DeleteFunc(all, func(e Entry) bool { return !e.inBatch() }), err
}

// BatchStart is the earliest time a waiting start of the batch may begin, zero when none waits
// for a time. A failed start waits for Retry and does not count.
func BatchStart(batch []Entry) time.Time {
	var first time.Time
	for _, e := range batch {
		if e.Type != TypeStart || e.Failed != "" {
			continue
		}
		if t, err := time.Parse(time.RFC3339, e.NotBefore); err == nil && (first.IsZero() || t.Before(first)) {
			first = t
		}
	}
	return first
}

// Edit changes a queued start.
func (s Store) Edit(id string, c Edit) (Entry, error) {
	var out Entry
	err := s.update(func(all []Entry) ([]Entry, error) {
		i := slices.IndexFunc(all, func(e Entry) bool { return e.ID == id })
		if i < 0 {
			return nil, ErrNotFound
		}
		e := &all[i]
		if e.Type != TypeStart {
			return nil, ErrNotStart
		}
		if c.Prompt != nil {
			p := strings.TrimSpace(*c.Prompt)
			switch {
			case e.Ref != "":
				return nil, ErrRefPrompt
			case p == "":
				return nil, ErrEmptyPrompt
			}
			if e.Title == firstLine(e.Prompt) { // a title taken from the prompt follows it
				e.Title = firstLine(p)
			}
			e.Prompt = p
		}
		if c.Title != nil {
			e.Title = cmp.Or(strings.TrimSpace(*c.Title), e.Ref, firstLine(e.Prompt))
		}
		if c.Account != nil {
			e.Account = *c.Account
		}
		out = *e
		return all, nil
	})
	return out, err
}

// Reorder puts the batch in the order of ids, which names each of its entries once. The other
// entries keep their places.
func (s Store) Reorder(ids []string) error {
	return s.update(func(all []Entry) ([]Entry, error) {
		var places []int
		batch := map[string]Entry{}
		for i, e := range all {
			if e.inBatch() {
				places = append(places, i)
				batch[e.ID] = e
			}
		}
		if len(ids) != len(places) {
			return nil, ErrBatchChanged
		}
		rank := 0
		for n, id := range ids {
			e, ok := batch[id]
			if !ok {
				return nil, ErrBatchChanged
			}
			if e.rank() < rank {
				return nil, ErrBatchOrder
			}
			delete(batch, id) // an id named twice is not found again
			rank = e.rank()
			all[places[n]] = e
		}
		return all, nil
	})
}

// StartBatch makes the waiting starts of the batch due now, or at the next clock ("HH:MM")
// when one is given. It returns them. Failed starts and job files stay as they are.
func (s Store) StartBatch(clock string, now time.Time) ([]Entry, error) {
	nb := ""
	if clock != "" {
		if !clockRE.MatchString(clock) {
			return nil, ErrClock
		}
		nb = NextDaily(now, clock).Format(time.RFC3339)
	}
	var out []Entry
	err := s.update(func(all []Entry) ([]Entry, error) {
		for i := range all {
			if e := &all[i]; e.inBatch() && e.Type == TypeStart && e.Failed == "" {
				e.NotBefore = nb
				out = append(out, *e)
			}
		}
		if len(out) == 0 {
			return nil, ErrBatchEmpty
		}
		return all, nil
	})
	return out, err
}
