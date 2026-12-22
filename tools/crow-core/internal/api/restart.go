package api

import (
	"net/http"
	"os"
)

// Restarter restarts core once its running work ends (item_542).
type Restarter interface {
	// Ask requests a restart. With now it cuts the running work; else it waits for it.
	// It returns the work it waits for or cuts, one line each, and whether it waits.
	Ask(now bool) (work []string, waiting bool, err error)
	// Work names what a restart would cut now, one line each.
	Work() []string
	// Status reports whether a restart waits, and why the last wait was given up ("" when it was not).
	Status() (waiting bool, gaveUp string)
}

// RestartReply answers GET and POST /api/restart.
type RestartReply struct {
	PID     int      `json:"pid"`               // the core that answers: a new pid means it restarted
	Waiting bool     `json:"waiting"`           // the restart waits for work
	Work    []string `json:"work"`              // what it waits for, or cuts with now
	GaveUp  string   `json:"gave_up,omitempty"` // why the last wait ended without a restart
}

func (s *Server) routeRestart(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/restart", func(w http.ResponseWriter, _ *http.Request) {
		if s.o.Restart == nil {
			fail(w, http.StatusServiceUnavailable, "restart is not wired in this server")
			return
		}
		waiting, gaveUp := s.o.Restart.Status()
		writeJSON(w, http.StatusOK, RestartReply{PID: os.Getpid(), Waiting: waiting, GaveUp: gaveUp, Work: append([]string{}, s.o.Restart.Work()...)})
	})
	mux.HandleFunc("POST /api/restart", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Now bool `json:"now"`
		}
		if !decode(w, r, &in, true) {
			return
		}
		if s.o.Restart == nil {
			fail(w, http.StatusServiceUnavailable, "restart is not wired in this server")
			return
		}
		work, waiting, err := s.o.Restart.Ask(in.Now)
		if err != nil {
			fail(w, http.StatusInternalServerError, "core did not restart: "+err.Error())
			return
		}
		writeJSON(w, http.StatusAccepted, RestartReply{PID: os.Getpid(), Waiting: waiting, Work: append([]string{}, work...)})
	})
}
