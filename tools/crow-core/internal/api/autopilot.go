package api

// Autopilot per project (item_445). GET /api/autopilot answers each registered project's
// flag and the latest autopilot decisions; POST /api/autopilot/{project} sets the flag.
// The tick that acts on the flags lives in crow-core serve (autopilot_cmd.go).

import (
	"fmt"
	"net/http"
	"time"

	"crow-core/internal/autopilot"
)

// AutopilotProject is one registered project and whether autopilot is on for it.
type AutopilotProject struct {
	Name  string `json:"name"`
	Scope string `json:"scope,omitempty"`
	On    bool   `json:"on"`
}

// AutopilotView is GET /api/autopilot. Lines are the latest decisions as Desk lines, newest first.
type AutopilotView struct {
	Projects  []AutopilotProject   `json:"projects"`
	Decisions []autopilot.Decision `json:"decisions"`
	Lines     []string             `json:"lines"`
	Waits     autopilot.WaitList   `json:"waits"` // what the last tick skipped, why and until when (item_527)
}

// AccountResets are the 5h and week resets of every account, from the last good plan body.
func (s *Server) AccountResets() []time.Time {
	e := s.ext["plan"]
	if e == nil {
		return nil
	}
	m, _ := s.extSection(e, false).Data.(map[string]any)
	resets, _ := m["resets"].(map[string]any)
	var out []time.Time
	for _, v := range resets {
		windows, _ := v.(map[string]any)
		for _, key := range []string{"5h", "week"} {
			if t, err := time.Parse(time.RFC3339, str(windows, key)); err == nil {
				out = append(out, t)
			}
		}
	}
	return out
}

func (s *Server) routeAutopilot(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/autopilot", s.autopilotGet)
	mux.HandleFunc("POST /api/autopilot/{project}", s.autopilotSet)
}

// DispatchSlots is the background slots in use and the cap, from the dispatch section.
func (s *Server) DispatchSlots() (busy, max int, err error) {
	m, err := s.recent("dispatch")
	if err != nil {
		return 0, 0, err
	}
	sl, _ := m["slots"].(map[string]any)
	b, _ := sl["busy"].(float64)
	mx, _ := sl["max"].(float64)
	if mx <= 0 {
		return 0, 0, fmt.Errorf("dispatch section has no slot cap")
	}
	return int(b), int(mx), nil
}

func (s *Server) autopilotGet(w http.ResponseWriter, r *http.Request) {
	st := autopilot.NewStore(s.o.Home)
	on, err := st.On()
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	flag := map[string]bool{}
	for _, p := range on {
		flag[p] = true
	}
	v := AutopilotView{Projects: []AutopilotProject{}, Decisions: []autopilot.Decision{}, Lines: []string{}}
	if m, err := s.live("projects"); err == nil {
		for _, p := range rows(m, "projects") {
			n := str(p, "name")
			v.Projects = append(v.Projects, AutopilotProject{Name: n, Scope: str(p, "scope"), On: flag[n]})
		}
	}
	recent, err := st.Recent(10)
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	for i := len(recent) - 1; i >= 0; i-- {
		v.Decisions = append(v.Decisions, recent[i])
		v.Lines = append(v.Lines, recent[i].Line())
	}
	if v.Waits, err = st.Waits(); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	reply(w, r, hash(v), v)
}

func (s *Server) autopilotSet(w http.ResponseWriter, r *http.Request) {
	var b struct {
		On bool `json:"on"`
	}
	if !decode(w, r, &b, false) {
		return
	}
	project := r.PathValue("project")
	if err := s.project(project); err != nil {
		liveFail(w, err, http.StatusBadRequest)
		return
	}
	if err := autopilot.NewStore(s.o.Home).Set(project, b.On); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	ev := LiveAction{TS: s.o.Now().UTC().Format(time.RFC3339), Actor: "owner", Surface: Surface,
		Action: "autopilot", Target: project, Project: project, OK: true, Message: map[bool]string{true: "on", false: "off"}[b.On]}
	_ = s.logAction(ev)
	writeJSON(w, http.StatusOK, map[string]any{"project": project, "on": b.On})
}
