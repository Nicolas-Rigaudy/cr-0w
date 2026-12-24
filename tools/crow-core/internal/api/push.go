package api

// Phone notices (item_178). Core watches what needs the owner (open inbox asks and
// approvals, session permission prompts, missions that ended) and sends one notice per new
// thing through push.Sender. Signals never notify. Nest subscribes through the routes below.

import (
	"context"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"crow-core/contract"
	"crow-core/internal/mission"
	"crow-core/internal/push"
)

// promptTTL is how stale the live sessions view may be before the watcher reads it again.
const promptTTL = 15 * time.Second

// pushWatch is the watcher state: the refs seen, seeded on the first good pass so a
// restart sends nothing for what was already waiting.
type pushWatch struct {
	seen   map[string]bool
	looked map[string]bool // prompts of unknown sessions that had their dispatch read
	seeded bool
}

// PushInfo is GET /api/push.
type PushInfo struct {
	PublicKey string        `json:"public_key"`
	Devices   []string      `json:"devices"`
	Ntfy      bool          `json:"ntfy"`
	Kinds     []string      `json:"kinds"`
	Settings  push.Settings `json:"settings"`
	Held      int           `json:"held"`
}

// PushSubscribe is the body of POST /api/push/subscribe: PushSubscription.toJSON() and a
// device label.
type PushSubscribe struct {
	Endpoint       string  `json:"endpoint"`
	ExpirationTime *int64  `json:"expirationTime"`
	Keys           pushKey `json:"keys"`
	Device         string  `json:"device"`
}

type pushKey struct {
	P256dh string `json:"p256dh"`
	Auth   string `json:"auth"`
}

// PushUnsubscribe is the body of POST /api/push/unsubscribe.
type PushUnsubscribe struct {
	Endpoint string `json:"endpoint"`
}

func (s *Server) routePush(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/push", s.pushInfo)
	mux.HandleFunc("POST /api/push/subscribe", s.pushSubscribe)
	mux.HandleFunc("POST /api/push/unsubscribe", s.pushUnsubscribe)
	mux.HandleFunc("POST /api/push/settings", s.pushSettings)
	mux.HandleFunc("POST /api/push/test", s.pushTest)
}

func (s *Server) pushOff(w http.ResponseWriter) bool {
	if s.o.Push == nil {
		fail(w, http.StatusServiceUnavailable, "push is off")
		return true
	}
	return false
}

func (s *Server) pushInfo(w http.ResponseWriter, r *http.Request) {
	if s.pushOff(w) {
		return
	}
	p := s.o.Push
	subs, err := p.Subscriptions()
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	st, err := p.Settings()
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	held, _ := p.Held()
	v := PushInfo{PublicKey: p.PublicKey(), Devices: []string{}, Ntfy: p.Cfg.NtfyServer != "" && p.Cfg.NtfyTopic != "",
		Kinds: push.Kinds, Settings: st, Held: len(held)}
	for _, x := range subs {
		v.Devices = append(v.Devices, x.Device)
	}
	reply(w, r, hash(v), v)
}

func (s *Server) pushSubscribe(w http.ResponseWriter, r *http.Request) {
	if s.pushOff(w) {
		return
	}
	var b PushSubscribe
	if !decode(w, r, &b, false) {
		return
	}
	var sub push.Subscription
	sub.Endpoint, sub.Keys.P256dh, sub.Keys.Auth = b.Endpoint, b.Keys.P256dh, b.Keys.Auth
	sub.Device = strings.TrimSpace(b.Device)
	if r := []rune(sub.Device); len(r) > 60 {
		sub.Device = string(r[:60])
	}
	if err := s.o.Push.Subscribe(sub); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	s.pushLog("subscribe", sub.Device)
	s.pushInfo(w, r)
}

func (s *Server) pushUnsubscribe(w http.ResponseWriter, r *http.Request) {
	if s.pushOff(w) {
		return
	}
	var b PushUnsubscribe
	if !decode(w, r, &b, false) {
		return
	}
	if _, err := s.o.Push.Unsubscribe(b.Endpoint); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	s.pushLog("unsubscribe", "")
	s.pushInfo(w, r)
}

func (s *Server) pushSettings(w http.ResponseWriter, r *http.Request) {
	if s.pushOff(w) {
		return
	}
	var b push.Settings
	if !decode(w, r, &b, false) {
		return
	}
	if err := s.o.Push.SaveSettings(b); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	s.pushLog("settings", "")
	s.pushInfo(w, r)
}

// pushTest sends one notice now, past mutes and quiet hours, so the owner sees a device works.
func (s *Server) pushTest(w http.ResponseWriter, r *http.Request) {
	if s.pushOff(w) {
		return
	}
	if !decode(w, r, &struct{}{}, true) {
		return
	}
	n := push.Notice{Kind: "test", Title: "CR-0W test notice", Tag: "test", URL: "/settings"}
	if err := s.o.Push.Send(r.Context(), n); err != nil {
		fail(w, http.StatusBadGateway, err.Error())
		return
	}
	s.pushInfo(w, r)
}

func (s *Server) pushLog(action, text string) {
	ev := LiveAction{TS: s.o.Now().UTC().Format(time.RFC3339), Actor: "owner", Surface: Surface,
		Action: "push", Target: action, Text: text, OK: true}
	if err := s.logAction(ev); err != nil && s.o.Logf != nil {
		s.o.Logf("push: not logged: %v", err)
	}
}

// PushOwner watches for things that need the owner until ctx ends. Each pass also sends
// the quiet-hours digest once the window is over.
func (s *Server) PushOwner(ctx context.Context, every time.Duration) {
	if s.o.Push == nil {
		return
	}
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		s.pushOnce(ctx)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// pushOnce sends a notice for every new event. It reports how many it sent.
func (s *Server) pushOnce(ctx context.Context) int {
	evs, ok := s.pushEvents()
	sent := 0
	if s.push.seen == nil {
		s.push.seen = map[string]bool{}
	}
	for _, ev := range evs {
		if s.push.seen[ev.Ref] {
			continue
		}
		s.push.seen[ev.Ref] = true
		if !s.push.seeded {
			continue
		}
		if err := s.o.Push.Notify(ctx, ev); err != nil && s.o.Logf != nil {
			s.o.Logf("push %s: %v", ev.Ref, err)
		}
		sent++
	}
	s.push.seeded = s.push.seeded || ok
	sent += s.pushAlerts(ctx)
	if _, err := s.o.Push.Flush(ctx); err != nil && s.o.Logf != nil {
		s.o.Logf("push digest: %v", err)
	}
	return sent
}

// pushEvents lists what needs the owner now; ok is false when the store failed to read.
// Refs stay seen for the life of core: an id comes back only as a new ref.
func (s *Server) pushEvents() ([]push.Event, bool) {
	var out []push.Event
	s.mu.Lock()
	items, err := s.o.Env.Inbox(false)
	var missions []contract.Mission
	d, derr := s.o.Env.Store.Dump()
	if derr == nil {
		missions = d.Missions
	}
	s.mu.Unlock()
	told := map[string]string{} // ask row -> the permission prompt it is about
	if asks, aerr := s.o.Env.ListAsks(); aerr == nil {
		for _, a := range asks {
			if a.Prompt != "" {
				told[mission.AskPrefix+a.ID] = a.Prompt
			}
		}
	}
	var again []push.Event // after the prompts themselves: one pass can see both
	if err == nil {
		for _, it := range items {
			if ev, ok := inboxEvent(it); ok {
				if ev.Replaces = told[it.ID]; ev.Replaces != "" {
					again = append(again, ev)
					continue
				}
				out = append(out, ev)
			}
		}
	}
	for _, m := range missions {
		if m.State == "done" || m.State == "failed" {
			out = append(out, push.Event{Kind: push.KindMission, Title: "Mission " + m.State + ": " + orDash(m.Project),
				Ref: "mission:" + m.ID + ":" + m.State + ":" + strconv.Itoa(len(m.Runs)), URL: "/desk/m/" + url.PathEscape(m.ID)})
		}
	}
	for _, a := range s.promptRows() {
		if ev, ok := promptEvent(a); ok {
			out = append(out, ev)
		}
	}
	return append(out, again...), err == nil && derr == nil
}

// promptRows are the live agents with their permission prompts. It starts a script only when a
// watched file moved: crow-prompt (0.1 s) for a prompt, crow-runs (5 s) for a session it does not
// know yet. Codex prompts come from crow-runs alone: a live codex session keeps the timed read.
func (s *Server) promptRows() []map[string]any {
	d, p := s.ext["dispatch"], s.ext[PromptsSection]
	if d == nil {
		return nil
	}
	due := func(e *ext, gap time.Duration, timed bool) bool {
		e.mu.Lock()
		defer e.mu.Unlock()
		age := s.o.Now().Sub(e.ran)
		return !e.running && age >= gap && (timed || e.ran.IsZero() || e.err != "" && age >= failWait || len(e.src.Watch) == 0 || e.moved())
	}
	agents := func() []map[string]any { return rows(s.current("dispatch"), "agents") }
	codex := slices.ContainsFunc(agents(), func(a map[string]any) bool { return str(a, "provider") == "codex" })
	if due(d, promptTTL, codex || p == nil) {
		s.Refresh("dispatch")
	}
	if p == nil {
		return agents()
	}
	if due(p, 0, false) {
		s.Refresh(PromptsSection)
	}
	ps := s.extSection(p, false)
	if s.unknownPrompt(ps, agents()) {
		s.Refresh("dispatch")
	}
	sec := Section{Data: s.current("dispatch")}
	m, _ := overlay(sec, ps).Data.(map[string]any)
	return rows(m, "agents")
}

// unknownPrompt says ps holds a prompt of a session agents does not list. Each prompt counts once.
func (s *Server) unknownPrompt(ps Section, agents []map[string]any) bool {
	m, _ := ps.Data.(map[string]any)
	prompts, _ := m["prompts"].(map[string]any)
	found := false
	for pid, x := range prompts {
		id := pid + ":" + str(asMap(x), "id")
		if s.push.looked[id] || slices.ContainsFunc(agents, func(a map[string]any) bool { return str(a, "pid") == pid }) {
			continue
		}
		if s.push.looked == nil {
			s.push.looked = map[string]bool{}
		}
		s.push.looked[id], found = true, true
	}
	return found
}

// asMap is x as an object, nil when it is none.
func asMap(x any) map[string]any {
	m, _ := x.(map[string]any)
	return m
}

// inboxEvent is the notice of an open inbox row. Signals and FYI reports never notify.
func inboxEvent(it contract.InboxItem) (push.Event, bool) {
	if it.State != "open" || it.Kind == "signal" || it.Type == "fyi" {
		return push.Event{}, false
	}
	ev := push.Event{Ref: "inbox:" + it.ID, URL: "/inbox?item=" + url.QueryEscape(it.ID), Urgent: it.Blocking}
	if slices.Contains([]string{"question", "choice"}, it.Type) || it.Kind == "ask" {
		ev.Kind, ev.Title = push.KindAsk, "Question from "+orDash(it.Project)
	} else {
		ev.Kind, ev.Title = push.KindApproval, "Approval waits: "+orDash(it.Project)
	}
	return ev, true
}

// promptEvent is the notice of a session waiting on a permission prompt. A work push or
// MR prompt is an approval: Nest allows it on Desk on the exact text (item_462), never from the notice.
func promptEvent(a map[string]any) (push.Event, bool) {
	p, _ := a["prompt"].(map[string]any)
	pid := str(a, "pid")
	if p == nil || pid == "" || str(p, "id") == "" {
		return push.Event{}, false
	}
	ev := push.Event{Kind: push.KindPrompt, Title: "Permission prompt: " + orDash(str(a, "project")),
		Ref: push.PromptRef(pid, str(p, "id")), URL: "/desk/" + url.PathEscape(pid)}
	if str(p, "work_approval") != "" {
		ev.Kind, ev.Title = push.KindApproval, "Approval waits: "+orDash(str(a, "project"))
	}
	return ev, true
}

func orDash(s string) string {
	if strings.TrimSpace(s) == "" {
		return "-"
	}
	return s
}
