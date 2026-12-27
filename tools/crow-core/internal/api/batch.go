package api

import (
	"errors"
	"fmt"
	"net/http"
	"time"

	"crow-core/internal/queue"
)

// The AFK batch (item_297): the tonight entries of the queue. POST /api/queue with when tonight
// adds one and DELETE /api/queue removes one.

// Batch is GET /api/queue/batch: the entries in start order. StartAt is the earliest time a
// waiting start may begin, empty when none waits for a time.
type Batch struct {
	Window  queue.Window  `json:"window"`
	StartAt string        `json:"start_at,omitempty"`
	Entries []queue.Entry `json:"entries"`
}

// BatchOrder is the body of PUT /api/queue/batch/order: every batch entry id, in the new order.
type BatchOrder struct {
	IDs []string `json:"ids"`
}

// BatchStart is the optional body of POST /api/queue/batch/start: At is a local HH:MM, empty for now.
type BatchStart struct {
	At string `json:"at,omitempty"`
}

func (s *Server) batchRead(w http.ResponseWriter, _ *http.Request) {
	if st, ok := s.batchStore(w); ok {
		s.batchReply(w, st)
	}
}

func (s *Server) batchStore(w http.ResponseWriter) (queue.Store, bool) {
	st, ok := s.queueStore()
	if !ok {
		fail(w, http.StatusServiceUnavailable, "no state dir: the queue is off")
	}
	return st, ok
}

func (s *Server) batchReply(w http.ResponseWriter, st queue.Store) {
	win, werr := st.Window()
	entries, err := st.Batch()
	if err = errors.Join(werr, err); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	out := Batch{Window: win, Entries: entries}
	if entries == nil {
		out.Entries = []queue.Entry{}
	}
	if t := queue.BatchStart(entries); !t.IsZero() {
		out.StartAt = t.Format(time.RFC3339)
	}
	writeJSON(w, http.StatusOK, out)
}

// batchFail replies with the status of a refused queue change.
func batchFail(w http.ResponseWriter, err error) {
	code := http.StatusInternalServerError
	switch {
	case errors.Is(err, queue.ErrNotFound):
		code = http.StatusNotFound
	case errors.Is(err, queue.ErrBatchChanged), errors.Is(err, queue.ErrBatchEmpty):
		code = http.StatusConflict
	case errors.Is(err, queue.ErrNotStart), errors.Is(err, queue.ErrRefPrompt), errors.Is(err, queue.ErrEmptyPrompt),
		errors.Is(err, queue.ErrBatchOrder), errors.Is(err, queue.ErrClock):
		code = http.StatusBadRequest
	}
	fail(w, code, err.Error())
}

// queueEdit changes the title, prompt or account of a queued start.
func (s *Server) queueEdit(w http.ResponseWriter, r *http.Request) {
	st, ok := s.batchStore(w)
	if !ok {
		return
	}
	var b queue.Edit
	if !decode(w, r, &b, false) {
		return
	}
	if b == (queue.Edit{}) {
		fail(w, http.StatusBadRequest, "give a title, a prompt or an account")
		return
	}
	if b.Account != nil {
		if err := s.account(*b.Account); err != nil {
			liveFail(w, err, http.StatusBadRequest)
			return
		}
	}
	e, err := st.Edit(r.URL.Query().Get("id"), b)
	if err != nil {
		batchFail(w, err)
		return
	}
	s.logQueue(LiveAction{Action: "queue_edit", Target: e.ID, Project: e.Project, Account: e.Account, Message: "edited " + e.Title})
	writeJSON(w, http.StatusOK, e)
}

func (s *Server) batchOrder(w http.ResponseWriter, r *http.Request) {
	st, ok := s.batchStore(w)
	if !ok {
		return
	}
	var b BatchOrder
	if !decode(w, r, &b, false) {
		return
	}
	if err := st.Reorder(b.IDs); err != nil {
		batchFail(w, err)
		return
	}
	s.logQueue(LiveAction{Action: "batch_order", Target: "afk", Message: fmt.Sprintf("%d entries in a new order", len(b.IDs))})
	s.batchReply(w, st)
}

// batchStart makes the batch due: the next core tick hands its starts over, in order.
func (s *Server) batchStart(w http.ResponseWriter, r *http.Request) {
	st, ok := s.batchStore(w)
	if !ok {
		return
	}
	var b BatchStart
	if !decode(w, r, &b, true) {
		return
	}
	started, err := st.StartBatch(b.At, s.o.Now())
	if err != nil {
		batchFail(w, err)
		return
	}
	at := "now"
	if b.At != "" {
		at = started[0].NotBefore
	}
	s.logQueue(LiveAction{Action: "batch_start", Target: "afk", Message: fmt.Sprintf("%d starts due %s", len(started), at)})
	s.batchReply(w, st)
}
