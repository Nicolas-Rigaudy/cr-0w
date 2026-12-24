package api

import (
	"errors"
	"fmt"
	"net/http"
	"strings"

	"crow-core/internal/queue"
)

// The queue (item_525): add a start for now, next, tonight (AFK window start) or every day at
// a time, list every entry in start order, cancel one. The core tick starts the due ones.
func (s *Server) routeEntries(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/queue", s.queueList)
	mux.HandleFunc("POST /api/queue", s.queueAdd)
	mux.HandleFunc("DELETE /api/queue", s.queueCancel)
	mux.HandleFunc("POST /api/queue/retry", s.queueRetry)
}

// QueueList is GET /api/queue: the AFK window and the entries in start order.
type QueueList struct {
	Window  queue.Window  `json:"window"`
	Entries []queue.Entry `json:"entries"`
}

func (s *Server) queueStore() (queue.Store, bool) {
	if s.o.StateDir == "" {
		return queue.Store{}, false
	}
	return queue.NewStore(s.o.StateDir), true
}

func (s *Server) queueList(w http.ResponseWriter, r *http.Request) {
	st, ok := s.queueStore()
	if !ok {
		fail(w, http.StatusServiceUnavailable, "no state dir: the queue is off")
		return
	}
	win, werr := st.Window()
	entries, err := st.List()
	if err = errors.Join(werr, err); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	if entries == nil {
		entries = []queue.Entry{}
	}
	writeJSON(w, http.StatusOK, QueueList{Window: win, Entries: entries})
}

func (s *Server) queueAdd(w http.ResponseWriter, r *http.Request) {
	st, ok := s.queueStore()
	if !ok {
		fail(w, http.StatusServiceUnavailable, "no state dir: the queue is off")
		return
	}
	var b queue.New
	if !decode(w, r, &b, false) {
		return
	}
	if err := s.project(b.Project); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	if err := s.account(b.Account); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	out, err := st.Add(b, s.o.Now())
	if errors.Is(err, queue.ErrDuplicate) {
		fail(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	s.logQueue(LiveAction{Action: "queue_add", Target: out.ID, Project: out.Project, Account: out.Account,
		Message: strings.TrimSpace(fmt.Sprintf("%s %s %s", out.When, out.Title, out.NotBefore))})
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) queueCancel(w http.ResponseWriter, r *http.Request) {
	st, ok := s.queueStore()
	if !ok {
		fail(w, http.StatusServiceUnavailable, "no state dir: the queue is off")
		return
	}
	id := r.URL.Query().Get("id")
	gone, err := st.Cancel(id)
	switch {
	case errors.Is(err, queue.ErrNotFound):
		fail(w, http.StatusNotFound, fmt.Sprintf("no queue entry %q", id))
		return
	case err != nil:
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	s.logQueue(LiveAction{Action: "queue_cancel", Target: gone.ID, Project: gone.Project, Message: "cancelled " + gone.Title})
	writeJSON(w, http.StatusOK, gone)
}

// queueRetry queues a start that failed for good again (item_555); the next tick starts it.
func (s *Server) queueRetry(w http.ResponseWriter, r *http.Request) {
	st, ok := s.queueStore()
	if !ok {
		fail(w, http.StatusServiceUnavailable, "no state dir: the queue is off")
		return
	}
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	id := r.URL.Query().Get("id")
	e, err := st.Retry(id)
	switch {
	case errors.Is(err, queue.ErrNotFound):
		fail(w, http.StatusNotFound, fmt.Sprintf("no queue entry %q", id))
		return
	case errors.Is(err, queue.ErrNotFailed):
		fail(w, http.StatusConflict, err.Error())
		return
	case err != nil:
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	s.logQueue(LiveAction{Action: "queue_retry", Target: e.ID, Project: e.Project, Message: "queued again"})
	writeJSON(w, http.StatusOK, e)
}

// logQueue appends an owner queue change to the action log; a log error is reported
// in the request log only, the change stands.
func (s *Server) logQueue(ev LiveAction) {
	ev.TS, ev.Actor, ev.Surface, ev.OK = s.o.Now().UTC().Format("2006-01-02T15:04:05Z07:00"), "owner", Surface, true
	if err := s.logAction(ev); err != nil && s.o.Logf != nil {
		s.o.Logf("queue: action log: %v", err)
	}
}
