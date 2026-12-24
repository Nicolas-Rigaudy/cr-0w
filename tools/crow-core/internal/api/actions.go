package api

// The write side of the core HTTP service (item_147): dispatch a mission, answer an inbox
// row, stop, cancel and hide. Each route calls the same mission function as the CLI with
// surface nest, so both write the same events. guard has already checked the owner
// login, the CSRF header and the origin.

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"crow-core/contract"
	"crow-core/internal/mission"
)

// Surface is what the API writes in action and answer events.
const Surface = "nest"

// maxBody caps a request body.
const maxBody = 64 << 10

// Dispatch is the body of POST /api/missions.
type Dispatch struct {
	Kind     string    `json:"kind"`
	Project  string    `json:"project"`
	Goal     string    `json:"goal"`
	EndState string    `json:"end_state"`
	Autonomy string    `json:"autonomy,omitempty"`
	Key      string    `json:"key,omitempty"`
	Gates    *[]string `json:"gates,omitempty"`
	// Scope overrides the project's registry scope (work, personal, hub); it drives the account pick (item_473).
	Scope string `json:"scope,omitempty"`
}

// Answer is the body of POST /api/missions/{id}/answer. Item names the row (its full id
// or the part after the mission id); empty takes the only open row. Verb defaults to
// answer. Version is the mission version the owner saw; an older one gets 409.
type Answer struct {
	Item string `json:"item,omitempty"`
	Verb string `json:"verb,omitempty"`
	Text string `json:"text,omitempty"`
	// Words are answer points, one per question ("q1: url"); Text follows them as a last point.
	Words   []string `json:"words,omitempty"`
	Version int      `json:"version"`
}

// Move is the body of POST /api/missions/{id}/move: To is the new place (1 = next), or
// Dir is up or down for one step.
type Move struct {
	To  int    `json:"to,omitempty"`
	Dir string `json:"dir,omitempty"`
}

// Cancel is the optional body of POST /api/missions/{id}/cancel.
type Cancel struct {
	Reason string `json:"reason,omitempty"`
}

func (s *Server) routeActions(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/missions", s.dispatch)
	mux.HandleFunc("POST /api/missions/{id}/answer", s.answer)
	mux.HandleFunc("POST /api/missions/{id}/reply", s.reply)
	mux.HandleFunc("POST /api/missions/{id}/stop", s.stop)
	mux.HandleFunc("POST /api/missions/{id}/note", s.note)
	mux.HandleFunc("POST /api/missions/{id}/steer", s.steer)
	mux.HandleFunc("POST /api/missions/{id}/cancel", s.cancel)
	mux.HandleFunc("POST /api/missions/{id}/move", s.move)
	mux.HandleFunc("POST /api/missions/{id}/next", s.next)
	mux.HandleFunc("POST /api/missions/{id}/start", s.startNow)
	mux.HandleFunc("POST /api/missions/{id}/continue", s.continueMission)
	mux.HandleFunc("POST /api/inbox/{id...}", s.hide)
	mux.HandleFunc("GET /api/asks/{id}", s.askShow)
	mux.HandleFunc("POST /api/asks/{id}/answer", s.askAnswer)
	mux.HandleFunc("POST /api/asks/{id}/cancel", s.askCancel)
	mux.HandleFunc("POST /api/approvals/{id}/answer", s.approvalAnswer)
	mux.HandleFunc("GET /api/decisions/{id}", s.afkShow)
	mux.HandleFunc("POST /api/decisions/{id}/answer", s.afkAnswer)
}

// AskView is the body of GET /api/asks/{id}: the record and its options as an inbox
// question, the shape the Nest option list reads.
type AskView struct {
	Ask      mission.Ask       `json:"ask"`
	Question contract.Question `json:"question"`
}

func (s *Server) askShow(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	a, err := exactAsk(s.o.Env, r.PathValue("id"))
	s.mu.Unlock()
	if err != nil {
		fail(w, status(err), err.Error())
		return
	}
	v := AskView{Ask: a, Question: a.InboxQuestion()}
	reply(w, r, hash(v), v)
}

// AskReply is the body of POST /api/asks/{id}/answer: the option numbers ("2", "1,3") or
// the owner's words. Cards (item_349) carries the picks with notes, Other and a general
// note instead of text.
type AskReply struct {
	Text  string            `json:"text"`
	Cards *mission.AskCards `json:"cards,omitempty"`
}

// askAnswer answers a crow ask (item_348). Core stores the answer and sends it to the
// asking session as the owner's words; a closed session keeps it on the record.
func (s *Server) askAnswer(w http.ResponseWriter, r *http.Request) {
	var b AskReply
	if !decode(w, r, &b, false) {
		return
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		if _, err := exactAsk(env, id); err != nil {
			return nil, err
		}
		if b.Cards != nil {
			return env.AnswerAskCards(id, *b.Cards, Surface)
		}
		return env.AnswerAsk(id, []string{b.Text}, Surface)
	})
}

// ApprovalReply is the body of POST /api/approvals/{id}/answer: approve or reject, the hash
// of the text on screen, and a note for a reject. 409 when the text changed since (item_175).
type ApprovalReply struct {
	Verb string `json:"verb"`
	Hash string `json:"hash"`
	Note string `json:"note,omitempty"`
}

func (s *Server) approvalAnswer(w http.ResponseWriter, r *http.Request) {
	var b ApprovalReply
	if !decode(w, r, &b, false) {
		return
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		if _, err := exactAsk(env, id); err != nil {
			return nil, err
		}
		return env.AnswerApproval(id, b.Verb, b.Hash, b.Note, Surface, ApprovalEvent(s.o.ActionLog, s.o.Now))
	})
}

// ApprovalEvent logs an approval answer in the action log at p, whatever surface gave it.
func ApprovalEvent(p string, now func() time.Time) func(mission.Ask) error {
	return func(a mission.Ask) error {
		return LogAction(p, LiveAction{TS: now().UTC().Format(time.RFC3339), Actor: "owner", Surface: a.Answer.Surface,
			Action: "approval-" + a.Answer.Text, Target: a.ID, Text: a.Title, Project: a.Project, TextHash: a.Answer.Hash,
			OK: true, Message: a.Answer.Note})
	}
}

func (s *Server) askCancel(w http.ResponseWriter, r *http.Request) {
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		if _, err := exactAsk(env, id); err != nil {
			return nil, err
		}
		return env.CancelAsk(id, Surface)
	})
}

// AfkView is the body of GET /api/decisions/{id}: an AFK decision (item_353) and its
// options as an inbox question.
type AfkView struct {
	Decision mission.AfkDecision `json:"decision"`
	Question contract.Question   `json:"question"`
}

func (s *Server) afkShow(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	d, err := s.o.Env.FindAfk(r.PathValue("id"))
	s.mu.Unlock()
	if err != nil {
		fail(w, status(err), err.Error())
		return
	}
	v := AfkView{Decision: d, Question: d.InboxQuestion()}
	reply(w, r, hash(v), v)
}

// AfkReply is the body of POST /api/decisions/{id}/answer: the option number (1 = first)
// and an optional note. Question is the text the owner saw: 409 when the id holds another one
// by now (item_549). Without it the id alone decides.
type AfkReply struct {
	Option   string `json:"option"`
	Note     string `json:"note,omitempty"`
	Question string `json:"question,omitempty"`
}

// afkAnswer records the owner's pick in decisions-<date>.md, the file the afk skill reads,
// and logs it as an owner action.
func (s *Server) afkAnswer(w http.ResponseWriter, r *http.Request) {
	var b AfkReply
	if !decode(w, r, &b, false) {
		return
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		a, err := env.AnswerAfk(id, b.Question, b.Option, b.Note, Surface)
		if err != nil {
			return nil, err
		}
		ev := LiveAction{TS: s.o.Now().UTC().Format(time.RFC3339), Actor: "owner", Surface: Surface,
			Action: "afk-answer", Target: id, Text: a.Decision.Pick, Project: a.Decision.Project, OK: true}
		if err := s.logAction(ev); err != nil {
			return nil, fmt.Errorf("answer written, action log: %w", err)
		}
		return a, nil
	})
}

// exactAsk refuses an ask id prefix, like exact for missions.
func exactAsk(env mission.Env, id string) (mission.Ask, error) {
	a, err := env.FindAsk(id)
	if err == nil && a.ID != id {
		err = fmt.Errorf("no ask %q: %w", id, mission.ErrNotFound)
	}
	return a, err
}

func (s *Server) dispatch(w http.ResponseWriter, r *http.Request) {
	var b Dispatch
	if !decode(w, r, &b, false) {
		return
	}
	spec := mission.Spec{Kind: b.Kind, Project: b.Project, Goal: b.Goal, EndState: b.EndState,
		Autonomy: b.Autonomy, Key: b.Key, Gates: b.Gates, Surface: Surface, Scope: mission.MissionScope(b.Scope)}
	s.act(w, http.StatusCreated, func(env mission.Env) (any, error) { return env.NewLive(spec) })
}

func (s *Server) answer(w http.ResponseWriter, r *http.Request) {
	var b Answer
	if !decode(w, r, &b, false) {
		return
	}
	if b.Version <= 0 {
		fail(w, http.StatusBadRequest, "version: want the mission version the answer is for")
		return
	}
	if b.Verb == "" {
		b.Verb = "answer"
	}
	rep := mission.Reply{Verb: b.Verb, Surface: Surface, Version: b.Version}
	rep.Words = append([]string{}, b.Words...)
	if b.Text != "" {
		rep.Words = append(rep.Words, b.Text)
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		it, err := env.MissionItem(id, b.Item)
		if err != nil {
			return nil, err
		}
		return env.InboxReply(it.ID, rep)
	})
}

// ReplyBody is the body of POST /api/missions/{id}/reply (item_461): the owner answers a
// done, failed or parked mission that has no open row. Words are points, one per
// question; Text follows them. Version is the mission version the owner saw (0 skips
// the check: a mission whose first report did not parse has none).
type ReplyBody struct {
	Text    string   `json:"text,omitempty"`
	Words   []string `json:"words,omitempty"`
	Version int      `json:"version"`
}

func (s *Server) reply(w http.ResponseWriter, r *http.Request) {
	var b ReplyBody
	if !decode(w, r, &b, false) {
		return
	}
	words := append([]string{}, b.Words...)
	if b.Text != "" {
		words = append(words, b.Text)
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		if err := exact(env, id); err != nil {
			return nil, err
		}
		return env.ReplyOpen(id, words, Surface, b.Version)
	})
}

func (s *Server) stop(w http.ResponseWriter, r *http.Request) {
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		if err := exact(env, id); err != nil {
			return nil, err
		}
		return env.Stop(id, Surface)
	})
}

// Note is the body of POST /api/missions/{id}/note: the owner's words for the next run.
type Note struct {
	Text string `json:"text"`
}

func (s *Server) note(w http.ResponseWriter, r *http.Request) {
	var b Note
	if !decode(w, r, &b, false) {
		return
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		if err := exact(env, id); err != nil {
			return nil, err
		}
		return env.Note(id, b.Text, Surface)
	})
}

// steer keeps an owner note a run of the mission reads once; same body as note.
func (s *Server) steer(w http.ResponseWriter, r *http.Request) {
	var b Note
	if !decode(w, r, &b, false) {
		return
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		if err := exact(env, id); err != nil {
			return nil, err
		}
		return env.Steer(id, b.Text, Surface)
	})
}

func (s *Server) cancel(w http.ResponseWriter, r *http.Request) {
	var b Cancel
	if !decode(w, r, &b, true) {
		return
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		if err := exact(env, id); err != nil {
			return nil, err
		}
		var rep CancelReply
		m, err := env.Cancel(id, b.Reason, Surface, func(w string) { rep.Warnings = append(rep.Warnings, w) })
		rep.Mission = m
		return rep, err
	})
}

// CancelReply is the reply of POST /api/missions/{id}/cancel: the cancelled mission, plus
// one warning per live run the kill failed on (item_279). The mission is cancelled either
// way; a warned run may still be alive.
type CancelReply struct {
	contract.Mission
	Warnings []string `json:"warnings,omitempty"`
}

// move places a queued mission (item_272). It answers the queue in its new order.
func (s *Server) move(w http.ResponseWriter, r *http.Request) {
	var b Move
	if !decode(w, r, &b, false) {
		return
	}
	step := map[string]int{"up": -1, "down": 1}[b.Dir]
	if (b.Dir != "" && step == 0) || (b.Dir == "") == (b.To == 0) {
		fail(w, http.StatusBadRequest, `want "to" (a place, 1 = next) or "dir" (up or down)`)
		return
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		if b.Dir != "" {
			return env.Step(id, step, Surface)
		}
		return env.Move(id, b.To, Surface)
	})
}

// next moves a queued mission to the head of the queue: it starts when a slot frees.
func (s *Server) next(w http.ResponseWriter, r *http.Request) {
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	id := r.PathValue("id")
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) { return env.Move(id, 1, Surface) })
}

// startNow starts a queued mission at once, past the run cap when it is reached, then
// runs a tick.
func (s *Server) startNow(w http.ResponseWriter, r *http.Request) {
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	id := r.PathValue("id")
	ok := s.act(w, http.StatusOK, func(env mission.Env) (any, error) { return env.StartNow(id, Surface) })
	if ok && s.tickNow != nil {
		s.tickNow()
	}
}

// continueMission resumes a mission paused by its budget on a raised one (item_486).
func (s *Server) continueMission(w http.ResponseWriter, r *http.Request) {
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	id := r.PathValue("id")
	ok := s.act(w, http.StatusOK, func(env mission.Env) (any, error) { return env.Continue(id, Surface) })
	if ok && s.tickNow != nil {
		s.tickNow()
	}
}

// hide serves POST /api/inbox/<row id>/hide. Row ids hold slashes, so the route takes
// the rest of the path and checks the last part. The optional question is the text the owner
// saw on an AFK decision, checked like AfkReply.
func (s *Server) hide(w http.ResponseWriter, r *http.Request) {
	rest := r.PathValue("id")
	const tail = "/hide"
	if len(rest) <= len(tail) || rest[len(rest)-len(tail):] != tail {
		fail(w, http.StatusNotFound, "no route")
		return
	}
	id := rest[:len(rest)-len(tail)]
	var b struct {
		Question string `json:"question"`
	}
	if !decode(w, r, &b, true) {
		return
	}
	s.act(w, http.StatusOK, func(env mission.Env) (any, error) {
		if strings.HasPrefix(id, mission.SignalPrefix) {
			return env.Hide(id, Surface) // a run signal is hidden from its run, outside the inbox
		}
		it, err := env.InboxShow(id)
		if err != nil {
			return nil, err
		}
		if it.Item.ID != id {
			return nil, fmt.Errorf("no inbox item %q: %w", id, mission.ErrNotFound)
		}
		if it.Item.Source == "afk" {
			a, err := env.HideAfk(id, b.Question, Surface)
			return a.Decision.Row(), err
		}
		return env.Hide(id, Surface)
	})
}

// exact refuses an id prefix: the CLI resolves prefixes, the API names missions in full.
func exact(env mission.Env, id string) error {
	m, err := env.Show(id)
	if err != nil {
		return err
	}
	if m.ID != id {
		return fmt.Errorf("no mission %q: %w", id, mission.ErrNotFound)
	}
	return nil
}

// act runs one action under the store lock, then folds its events into the store.
func (s *Server) act(w http.ResponseWriter, code int, do func(mission.Env) (any, error)) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, err := do(s.o.Env)
	if err != nil {
		fail(w, status(err), err.Error())
		return false
	}
	if err := s.syncStore(); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return false
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
	return true
}

func status(err error) int {
	switch {
	case errors.Is(err, mission.ErrNotFound):
		return http.StatusNotFound
	case errors.Is(err, mission.ErrInvalid):
		return http.StatusBadRequest
	case errors.Is(err, mission.ErrConflict):
		return http.StatusConflict
	}
	return http.StatusInternalServerError
}

// decode reads a JSON body into v. Unknown fields are refused. optional lets an empty
// body through.
func decode(w http.ResponseWriter, r *http.Request, v any, optional bool) bool {
	return decodeN(w, r, v, optional, maxBody)
}

// decodeN is decode with its own body limit (a send carrying files).
func decodeN(w http.ResponseWriter, r *http.Request, v any, optional bool, limit int64) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit))
	dec.DisallowUnknownFields()
	err := dec.Decode(v)
	if optional && errors.Is(err, io.EOF) {
		return true
	}
	if err != nil {
		fail(w, http.StatusBadRequest, "body: "+err.Error())
		return false
	}
	if dec.More() {
		fail(w, http.StatusBadRequest, "body: one JSON object only")
		return false
	}
	return true
}
