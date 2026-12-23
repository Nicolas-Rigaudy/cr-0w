package api

import (
	"errors"
	"net/http"
	"time"

	"crow-core/internal/queuelog"
)

// QueueWindow reads the bounds of a report: since is a time or a duration back from until,
// until a time (empty: now).
func QueueWindow(since, until string, now time.Time) (from, to time.Time, err error) {
	to = now
	if until != "" {
		if to, err = time.Parse(time.RFC3339, until); err != nil {
			return from, to, errors.New("until: want an RFC 3339 time")
		}
	}
	if since == "" {
		since = "24h"
	}
	if d, derr := time.ParseDuration(since); derr == nil {
		from = to.Add(-d)
	} else if from, err = time.Parse(time.RFC3339, since); err != nil {
		return from, to, errors.New("since: want an RFC 3339 time or a duration such as 24h")
	}
	if !from.Before(to) {
		return from, to, errors.New("since must be before until")
	}
	return from, to, nil
}

// queueReport is GET /api/queue/report?since=&until=: the figures of a window from the log.
// Its projects and kinds feed the Work strip and the weekly kind table (item_532).
func (s *Server) queueReport(w http.ResponseWriter, r *http.Request) {
	if s.o.StateDir == "" {
		fail(w, http.StatusServiceUnavailable, "no state dir: the queue is off")
		return
	}
	since, until, err := QueueWindow(r.URL.Query().Get("since"), r.URL.Query().Get("until"), s.o.Now())
	if err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	rows, err := queuelog.NewStore(s.o.StateDir, "").Rows(since)
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, queuelog.Build(rows, since, until, queuelog.Asked, queuelog.Extra{}))
}

// queueReportOpened is POST /api/queue/report/opened {until}: the owner opened the report that
// ends there. The next return report starts from it.
func (s *Server) queueReportOpened(w http.ResponseWriter, r *http.Request) {
	if s.o.StateDir == "" {
		fail(w, http.StatusServiceUnavailable, "no state dir: the queue is off")
		return
	}
	var in struct {
		Until string `json:"until"`
	}
	if !decode(w, r, &in, false) {
		return
	}
	until, err := time.Parse(time.RFC3339, in.Until)
	if err != nil || until.After(s.o.Now()) {
		fail(w, http.StatusBadRequest, "until: want the RFC 3339 end of a sent report")
		return
	}
	if err := queuelog.NewStore(s.o.StateDir, "").Open(until); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
