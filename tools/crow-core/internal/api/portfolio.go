package api

import (
	"errors"
	"net/http"
	"slices"
	"strings"
)

// PortfolioScript owns the Projects page cards and the owner's health pins (item_326).
const PortfolioScript = "crow-portfolio"

// portfolioHealth is the health a pin may set, as crow-portfolio names it.
var portfolioHealth = []string{"late", "at risk", "on time", "no date", "idle"}

// PinHealth is the body of POST /api/portfolio/{project}/pin.
type PinHealth struct {
	Health string `json:"health"`
	Reason string `json:"reason"`
}

func (s *Server) routePortfolio(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/portfolio/{project}/pin", s.pinHealth)
	mux.HandleFunc("POST /api/portfolio/{project}/unpin", s.unpinHealth)
}

// pinHealth replaces a project's computed health with the owner's for 7 days (item_329).
func (s *Server) pinHealth(w http.ResponseWriter, r *http.Request) {
	project := r.PathValue("project")
	if err := s.project(project); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	var b PinHealth
	if !decode(w, r, &b, false) {
		return
	}
	b.Reason = strings.TrimSpace(b.Reason)
	switch {
	case !slices.Contains(portfolioHealth, b.Health):
		liveFail(w, errors.New("health is one of: "+strings.Join(portfolioHealth, ", ")), http.StatusBadRequest)
		return
	case b.Reason == "" || len(b.Reason) > 300 || strings.ContainsAny(b.Reason, "\n\r"):
		liveFail(w, errors.New("reason: one line, 1 to 300 characters"), http.StatusBadRequest)
		return
	}
	ev := LiveAction{Action: "pin", Target: project + " " + b.Health, Text: b.Reason, Project: project}
	s.runAction(w, ev, nil, PortfolioScript, "pin", project, b.Health, "--reason", b.Reason)
	s.Refresh("portfolio")
}

func (s *Server) unpinHealth(w http.ResponseWriter, r *http.Request) {
	project := r.PathValue("project")
	if err := s.project(project); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	s.runAction(w, LiveAction{Action: "unpin", Target: project, Project: project}, nil, PortfolioScript, "unpin", project)
	s.Refresh("portfolio")
}
