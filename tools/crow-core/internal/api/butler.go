package api

// Butler chat (item_176): the owner talks to CR-0W from Nest. The process bridge lives
// in internal/butler; these routes read a conversation and add the owner's messages.
// Nest polls GET with after=<last seq> while a reply is being written.

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"crow-core/internal/butler"
)

func (s *Server) routeButler(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/butler/{conv}", s.butlerGet)
	mux.HandleFunc("POST /api/butler/{conv}/say", s.butlerSay)
	mux.HandleFunc("POST /api/butler/{conv}/clear", s.butlerClear)
	mux.HandleFunc("POST /api/butler/{conv}/permission", s.butlerPermission)
	mux.HandleFunc("POST /api/butler/{conv}/ask/{id}", s.butlerAnswer)
}

// PermissionAsk is POST /api/butler/{conv}/permission, sent by the butler's permission
// prompt tool. It waits until the owner answers in Nest or the ask times out.
type PermissionAsk struct {
	ToolName string          `json:"tool_name"`
	Input    json.RawMessage `json:"input"`
}

// Decision answers a PermissionAsk.
type Decision struct {
	Allow bool   `json:"allow"`
	Why   string `json:"why,omitempty"`
}

func (s *Server) butlerPermission(w http.ResponseWriter, r *http.Request) {
	if s.o.Butler == nil {
		fail(w, http.StatusNotFound, "butler disabled on this core")
		return
	}
	var in PermissionAsk
	if !decode(w, r, &in, false) {
		return
	}
	if in.ToolName == "" {
		fail(w, http.StatusBadRequest, "tool_name: required")
		return
	}
	allow, why, err := s.o.Butler.Permission(r.Context(), r.PathValue("conv"), in.ToolName, in.Input)
	if err != nil {
		fail(w, butlerStatus(err), err.Error())
		return
	}
	writeJSON(w, http.StatusOK, Decision{Allow: allow, Why: why})
}

// AskAnswer is POST /api/butler/{conv}/ask/{id}: the owner's tap on an open ask.
type AskAnswer struct {
	Allow bool `json:"allow"`
}

func (s *Server) butlerAnswer(w http.ResponseWriter, r *http.Request) {
	if s.o.Butler == nil {
		fail(w, http.StatusNotFound, "butler disabled on this core")
		return
	}
	var in AskAnswer
	if !decode(w, r, &in, false) {
		return
	}
	conv := r.PathValue("conv")
	if err := s.o.Butler.Answer(conv, r.PathValue("id"), in.Allow); err != nil {
		code := butlerStatus(err)
		if errors.Is(err, butler.ErrNoAsk) {
			code = http.StatusConflict
		}
		fail(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// butlerClear is POST /api/butler/{conv}/clear: a fresh conversation, transcript kept.
func (s *Server) butlerClear(w http.ResponseWriter, r *http.Request) {
	if s.o.Butler == nil {
		fail(w, http.StatusNotFound, "butler disabled on this core")
		return
	}
	v, err := s.o.Butler.Clear(r.PathValue("conv"))
	if err != nil {
		fail(w, butlerStatus(err), err.Error())
		return
	}
	writeJSON(w, http.StatusOK, v)
}

// Say is POST /api/butler/{conv}/say. Account is the account of this turn and the next
// ones; empty keeps the current choice (auto when none was made).
type Say struct {
	Text    string  `json:"text"`
	Surface string  `json:"surface,omitempty"` // nest, phone
	View    string  `json:"view,omitempty"`    // the screen and picked item, for the butler only
	Account *string `json:"account,omitempty"` // "" = back to auto
}

func (s *Server) butlerGet(w http.ResponseWriter, r *http.Request) {
	if s.o.Butler == nil {
		fail(w, http.StatusNotFound, "butler disabled on this core")
		return
	}
	after, _ := strconv.Atoi(r.URL.Query().Get("after"))
	v, err := s.o.Butler.Get(r.PathValue("conv"), after)
	if err != nil {
		fail(w, butlerStatus(err), err.Error())
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (s *Server) butlerSay(w http.ResponseWriter, r *http.Request) {
	if s.o.Butler == nil {
		fail(w, http.StatusNotFound, "butler disabled on this core")
		return
	}
	var in Say
	if !decode(w, r, &in, false) {
		return
	}
	switch in.Surface {
	case "", "nest", "phone":
	default:
		fail(w, http.StatusBadRequest, "surface: nest or phone")
		return
	}
	conv := r.PathValue("conv")
	if in.Account != nil {
		if err := s.account(*in.Account); err != nil {
			fail(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.o.Butler.SetAccount(conv, *in.Account); err != nil {
			fail(w, butlerStatus(err), err.Error())
			return
		}
	}
	msg, err := s.o.Butler.Say(conv, in.Text, in.Surface, in.View)
	if err != nil && msg.Seq == 0 {
		fail(w, butlerStatus(err), err.Error())
		return
	}
	// A start failure is already a note in the transcript: the message was kept.
	writeJSON(w, http.StatusAccepted, msg)
}

func butlerStatus(err error) int {
	if errors.Is(err, butler.ErrConv) {
		return http.StatusBadRequest
	}
	if err != nil && err.Error() == "text: required" {
		return http.StatusBadRequest
	}
	return http.StatusInternalServerError
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
}
