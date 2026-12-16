package api

import (
	"errors"
	"fmt"
	"net/http"

	"crow-core/internal/schedule"
)

// Scheduled starts (item_454): set a start for tonight (AFK window start) or every day at a
// time, list them with their expected start, cancel one. The core tick queues them.
func (s *Server) routeSchedule(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/schedule", s.scheduleList)
	mux.HandleFunc("POST /api/schedule", s.scheduleAdd)
	mux.HandleFunc("DELETE /api/schedule", s.scheduleCancel)
}

// ScheduleList is GET /api/schedule: the AFK window and the pending starts, soonest first.
type ScheduleList struct {
	Window schedule.Window  `json:"window"`
	Starts []schedule.Start `json:"starts"`
}

func (s *Server) scheduleStore() (schedule.Store, bool) {
	if s.o.Home == "" {
		return schedule.Store{}, false
	}
	return schedule.NewStore(s.o.Home), true
}

func (s *Server) scheduleList(w http.ResponseWriter, r *http.Request) {
	st, ok := s.scheduleStore()
	if !ok {
		fail(w, http.StatusServiceUnavailable, "no CROW_HOME: scheduled starts are off")
		return
	}
	win, werr := st.Window()
	starts, err := st.List()
	if err = errors.Join(werr, err); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	if starts == nil {
		starts = []schedule.Start{}
	}
	writeJSON(w, http.StatusOK, ScheduleList{Window: win, Starts: starts})
}

func (s *Server) scheduleAdd(w http.ResponseWriter, r *http.Request) {
	st, ok := s.scheduleStore()
	if !ok {
		fail(w, http.StatusServiceUnavailable, "no CROW_HOME: scheduled starts are off")
		return
	}
	var b schedule.New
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
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	s.logSchedule(LiveAction{Action: "schedule_add", Target: out.ID, Project: out.Project, Account: out.Account,
		Message: fmt.Sprintf("%s %s, expected start %s", out.When, out.Title, out.Next)})
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) scheduleCancel(w http.ResponseWriter, r *http.Request) {
	st, ok := s.scheduleStore()
	if !ok {
		fail(w, http.StatusServiceUnavailable, "no CROW_HOME: scheduled starts are off")
		return
	}
	id := r.URL.Query().Get("id")
	gone, err := st.Cancel(id)
	switch {
	case errors.Is(err, schedule.ErrNotFound):
		fail(w, http.StatusNotFound, fmt.Sprintf("no scheduled start %q", id))
		return
	case err != nil:
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	s.logSchedule(LiveAction{Action: "schedule_cancel", Target: gone.ID, Project: gone.Project, Message: "cancelled " + gone.Title})
	writeJSON(w, http.StatusOK, gone)
}

// logSchedule appends an owner schedule change to the action log; a log error is reported
// in the request log only, the change stands.
func (s *Server) logSchedule(ev LiveAction) {
	ev.TS, ev.Actor, ev.Surface, ev.OK = s.o.Now().UTC().Format("2006-01-02T15:04:05Z07:00"), "owner", Surface, true
	if err := s.logAction(ev); err != nil && s.o.Logf != nil {
		s.o.Logf("schedule: action log: %v", err)
	}
}
