package api

// Butler is the front desk for the supervisor (item_415). Butler announces each open
// supervisor ask once in its chat, messages live children as an agent, and Nest reads
// and replies to the supervisor's own conversation from the Butler sidebar.

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	"crow-core/internal/butler"
	"crow-core/internal/mission"
)

// supervisorConv is the supervisor's conversation id in its manager (supervisor.Conv).
const supervisorConv = "supervisor"

// butlerConv is Butler's own conversation, where the asks are announced.
const butlerConv = "main"

// childLabel is the --from label of the messages Butler sends to children.
const childLabel = "butler"

// bigQuestion is the question length past which an ask stays in the Inbox.
const bigQuestion = 280

func (s *Server) routeFrontDesk(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/supervisor", s.supervisorGet)
	mux.HandleFunc("POST /api/supervisor/say", s.supervisorSay)
	mux.HandleFunc("POST /api/children/{id}/send", s.childSend)
}

func (s *Server) supervisorGet(w http.ResponseWriter, r *http.Request) {
	if s.o.Supervisor == nil {
		fail(w, http.StatusNotFound, "supervisor disabled on this core")
		return
	}
	after, _ := strconv.Atoi(r.URL.Query().Get("after"))
	v, err := s.o.Supervisor.Get(supervisorConv, after)
	if err != nil {
		fail(w, butlerStatus(err), err.Error())
		return
	}
	writeJSON(w, http.StatusOK, v)
}

// supervisorSay is the owner's reply in the supervisor thread: the supervisor reads it
// as the owner's words, queued behind a running turn.
func (s *Server) supervisorSay(w http.ResponseWriter, r *http.Request) {
	if s.o.Supervisor == nil {
		fail(w, http.StatusNotFound, "supervisor disabled on this core")
		return
	}
	var in Say
	if !decode(w, r, &in, false) {
		return
	}
	msg, err := s.o.Supervisor.Say(supervisorConv, in.Text, "nest", "")
	if err != nil && msg.Seq == 0 {
		fail(w, butlerStatus(err), err.Error())
		return
	}
	writeJSON(w, http.StatusAccepted, msg)
}

// ChildSend is POST /api/children/{id}/send: Butler's message to a live child.
type ChildSend struct {
	Text string `json:"text"`
}

// childSend messages a live child as Butler (an agent message, no owner approval).
func (s *Server) childSend(w http.ResponseWriter, r *http.Request) {
	var in ChildSend
	if !decodeN(w, r, &in, false, maxSendBody) {
		return
	}
	if strings.TrimSpace(in.Text) == "" {
		fail(w, http.StatusBadRequest, "text: required")
		return
	}
	id := r.PathValue("id")
	ev := LiveAction{Action: "child-send", Target: id, Text: in.Text}
	s.runAction(w, ev, nil, "crow-children", "send", "--id", id, "--text", in.Text, "--from", childLabel, "--json")
	go s.Refresh("children")
}

// AnnounceAsks posts the open supervisor asks in Butler's chat, once each, until ctx ends.
func (s *Server) AnnounceAsks(ctx context.Context, every time.Duration) {
	if s.o.Butler == nil {
		return
	}
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		s.announceOnce()
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// announceOnce posts the open supervisor asks Butler has not announced yet.
func (s *Server) announceOnce() int {
	s.mu.Lock()
	all, err := s.o.Env.ListAsks()
	s.mu.Unlock()
	if err != nil {
		return 0
	}
	var out []butler.InboxAsk
	for _, a := range all {
		if a.State == "open" && a.Child != "" {
			out = append(out, deskAsk(a))
		}
	}
	if len(out) == 0 {
		return 0
	}
	n, _ := s.o.Butler.Announce(butlerConv, out)
	return n
}

// deskAsk is the chat form of a supervisor ask. A small ask is one question with up to
// four single-pick options; anything else (a board, several picks, a free answer, a long
// question) is big and opens in the Inbox.
func deskAsk(a mission.Ask) butler.InboxAsk {
	opts := make([]string, len(a.Options))
	for i, o := range a.Options {
		opts[i] = o.Label
	}
	q := strings.TrimSpace(a.Question)
	if q == "" {
		q = strings.TrimSpace(a.Title)
	}
	big := len(opts) == 0 || len(opts) > 4 || a.Multi || len(a.Attachments) > 0 || len([]rune(q)) > bigQuestion
	rec := a.Recommend
	if rec < 0 || rec > len(opts) {
		rec = 0
	}
	return butler.InboxAsk{ID: a.ID, Child: a.Child, Project: a.Project, Question: q, Options: opts, Recommend: rec, Big: big}
}
