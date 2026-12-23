package push

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The kinds of notice, each one muteable in Nest settings.
const (
	KindAsk      = "ask"      // a question or a choice in the inbox
	KindApproval = "approval" // a gate or a work approval: never answered from the notice
	KindPrompt   = "prompt"   // a session waits on a permission prompt
	KindMission  = "mission"  // a mission ended (done or failed)
	KindAlert    = "alert"    // a watcher found something broken (credentials, item_386)
)

// Kinds lists every kind, in settings order.
var Kinds = []string{KindAsk, KindApproval, KindPrompt, KindMission, KindAlert}

// Event is one thing that needs the owner. Title names the kind and the project only.
type Event struct {
	Kind   string `json:"kind"`
	Title  string `json:"title"`
	Ref    string `json:"ref"` // stable key: the notice tag, and the dedupe key while held
	URL    string `json:"url"` // Nest path the tap opens
	Urgent bool   `json:"urgent,omitempty"`
	// Replaces is the prompt ref this event tells again (item_531): only one of the two reaches the phone.
	Replaces string `json:"replaces,omitempty"`
}

const (
	promptPrefix = "prompt:"
	sentKept     = 200 // prompt refs kept in sent.json
)

// PromptRef is the ref of a permission prompt: the session's pid and the prompt's id.
func PromptRef(pid, id string) string { return promptPrefix + pid + ":" + id }

// Notice is the payload the phone gets: no work text, well under 4096 bytes.
type Notice struct {
	Kind  string `json:"kind"`
	Title string `json:"title"`
	Tag   string `json:"tag"`
	URL   string `json:"url"`
	Count int    `json:"count,omitempty"` // events folded in a digest
}

// titleMax caps a notice title, in runes.
const titleMax = 80

// Quiet is a daily window in local time ("22:00" to "07:30") when non-urgent notices wait.
type Quiet struct {
	Start string `json:"start"`
	End   string `json:"end"`
}

// Settings is what Nest settings edit: quiet hours and muted kinds.
type Settings struct {
	Quiet *Quiet   `json:"quiet"`
	Mute  []string `json:"mute"`
}

// Check reports why the settings cannot be saved, or nil.
func (st Settings) Check() error {
	for _, k := range st.Mute {
		if !slices.Contains(Kinds, k) {
			return fmt.Errorf("mute: unknown kind %q", k)
		}
	}
	if st.Quiet != nil {
		if _, err := clock(st.Quiet.Start); err != nil {
			return fmt.Errorf("quiet.start: %w", err)
		}
		if _, err := clock(st.Quiet.End); err != nil {
			return fmt.Errorf("quiet.end: %w", err)
		}
	}
	return nil
}

// clock parses "HH:MM" into minutes after midnight.
func clock(s string) (int, error) {
	h, m, ok := strings.Cut(s, ":")
	hh, err1 := strconv.Atoi(h)
	mm, err2 := strconv.Atoi(m)
	if !ok || len(m) != 2 || err1 != nil || err2 != nil || hh < 0 || hh > 23 || mm < 0 || mm > 59 {
		return 0, fmt.Errorf("want HH:MM, got %q", s)
	}
	return hh*60 + mm, nil
}

// In reports whether t falls in the quiet window. Equal ends mean no window.
func (q *Quiet) In(t time.Time) bool {
	if q == nil {
		return false
	}
	a, err1 := clock(q.Start)
	b, err2 := clock(q.End)
	if err1 != nil || err2 != nil || a == b {
		return false
	}
	m := t.Hour()*60 + t.Minute()
	if a < b {
		return m >= a && m < b
	}
	return m >= a || m < b
}

// Config is the local setup: the ntfy topic and the VAPID contact.
type Config struct {
	NtfyServer string // https://ntfy.sh or a self-hosted server; empty turns ntfy off
	NtfyTopic  string
	NtfyToken  string // access token for a protected topic, optional
	Contact    string // VAPID subject: mailto: or https: URL the push services may write to
	NestURL    string // public Nest base URL, for the ntfy tap link
}

// Sender is the one way out to the phone: both channels, the same mutes and quiet hours.
type Sender struct {
	Dir    string // local state folder, files 0600
	Cfg    Config
	Client *http.Client
	Now    func() time.Time
	Logf   func(string, ...any)

	mu   sync.Mutex
	keys *Keys
}

// Open loads or creates the VAPID keys under dir.
func Open(dir string, cfg Config) (*Sender, error) {
	k, err := LoadKeys(filepath.Join(dir, "vapid.json"))
	if err != nil {
		return nil, err
	}
	if cfg.Contact == "" {
		cfg.Contact = "mailto:owner@localhost"
	}
	return &Sender{Dir: dir, Cfg: cfg, Client: &http.Client{Timeout: 10 * time.Second}, Now: time.Now, Logf: func(string, ...any) {}, keys: k}, nil
}

// PublicKey is the application server key for PushManager.subscribe.
func (s *Sender) PublicKey() string { return s.keys.Public() }

func (s *Sender) path(name string) string { return filepath.Join(s.Dir, name) }

func readJSON(path string, v any) error {
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return json.Unmarshal(raw, v)
}

func writeJSON(path string, v any) error {
	raw, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	return writePrivate(path, append(raw, '\n'))
}

// Subscriptions lists the stored devices.
func (s *Sender) Subscriptions() ([]Subscription, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.subs()
}

func (s *Sender) subs() ([]Subscription, error) {
	out := []Subscription{}
	err := readJSON(s.path("subscriptions.json"), &out)
	return out, err
}

// Subscribe stores a device, replacing the one with the same endpoint.
func (s *Sender) Subscribe(sub Subscription) error {
	if err := sub.Check(); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	all, err := s.subs()
	if err != nil {
		return err
	}
	all = slices.DeleteFunc(all, func(x Subscription) bool { return x.Endpoint == sub.Endpoint })
	if sub.Created == "" {
		sub.Created = s.Now().UTC().Format(time.RFC3339)
	}
	return writeJSON(s.path("subscriptions.json"), append(all, sub))
}

// Unsubscribe forgets a device. It reports whether one was stored.
func (s *Sender) Unsubscribe(endpoint string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.drop(endpoint)
}

func (s *Sender) drop(endpoint string) (bool, error) {
	all, err := s.subs()
	if err != nil {
		return false, err
	}
	n := len(all)
	all = slices.DeleteFunc(all, func(x Subscription) bool { return x.Endpoint == endpoint })
	if len(all) == n {
		return false, nil
	}
	return true, writeJSON(s.path("subscriptions.json"), all)
}

// Settings reads quiet hours and mutes; none set means every kind, any hour.
func (s *Sender) Settings() (Settings, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.settings()
}

func (s *Sender) settings() (Settings, error) {
	st := Settings{Mute: []string{}}
	err := readJSON(s.path("settings.json"), &st)
	if st.Mute == nil {
		st.Mute = []string{}
	}
	return st, err
}

// SaveSettings checks and writes the settings.
func (s *Sender) SaveSettings(st Settings) error {
	if err := st.Check(); err != nil {
		return err
	}
	if st.Mute == nil {
		st.Mute = []string{}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return writeJSON(s.path("settings.json"), st)
}

// Held lists the events waiting for the end of quiet hours.
func (s *Sender) Held() ([]Event, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.held()
}

func (s *Sender) held() ([]Event, error) {
	out := []Event{}
	err := readJSON(s.path("held.json"), &out)
	return out, err
}

// Notify sends one event: dropped when its kind is muted, held during quiet hours unless
// urgent, sent on both channels otherwise.
func (s *Sender) Notify(ctx context.Context, ev Event) error {
	s.mu.Lock()
	st, err := s.settings()
	if err != nil {
		s.mu.Unlock()
		return err
	}
	if slices.Contains(st.Mute, ev.Kind) {
		s.mu.Unlock()
		return nil
	}
	if ev.Replaces != "" {
		if told, err := s.replace(ev.Replaces); err != nil || told {
			s.mu.Unlock()
			return err
		}
	}
	if !ev.Urgent && st.Quiet.In(s.Now()) {
		defer s.mu.Unlock()
		held, err := s.held()
		if err != nil {
			return err
		}
		if slices.ContainsFunc(held, func(x Event) bool { return x.Ref == ev.Ref }) {
			return nil
		}
		return writeJSON(s.path("held.json"), append(held, ev))
	}
	s.mu.Unlock()
	n, err := s.deliver(ctx, Notice{Kind: ev.Kind, Title: ev.Title, Tag: ev.Ref, URL: ev.URL}, ev.Urgent)
	return errors.Join(err, s.markSent(n, ev))
}

// replace reports whether ref's own notice already went out. One still held for the digest is dropped.
func (s *Sender) replace(ref string) (told bool, err error) {
	var sent []string
	if err := readJSON(s.path("sent.json"), &sent); err != nil {
		return false, err
	}
	if slices.Contains(sent, ref) {
		return true, nil
	}
	held, err := s.held()
	if err != nil {
		return false, err
	}
	left := slices.DeleteFunc(slices.Clone(held), func(x Event) bool { return x.Ref == ref })
	if len(left) == len(held) {
		return false, nil
	}
	return false, writeJSON(s.path("held.json"), left)
}

// markSent records the prompts a delivered notice told, on disk: a restart of core must not tell them
// again. reached is how many channels took the notice.
func (s *Sender) markSent(reached int, evs ...Event) error {
	var refs []string
	for _, ev := range evs {
		if strings.HasPrefix(ev.Ref, promptPrefix) {
			refs = append(refs, ev.Ref)
		}
	}
	if reached == 0 || len(refs) == 0 {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	var sent []string
	if err := readJSON(s.path("sent.json"), &sent); err != nil {
		return err
	}
	sent = append(sent, refs...)
	return writeJSON(s.path("sent.json"), sent[max(0, len(sent)-sentKept):])
}

// Flush sends one digest of the held events once quiet hours are over. It reports how
// many events the digest folded.
func (s *Sender) Flush(ctx context.Context) (int, error) {
	s.mu.Lock()
	st, err := s.settings()
	if err != nil {
		s.mu.Unlock()
		return 0, err
	}
	held, err := s.held()
	if err != nil || len(held) == 0 || st.Quiet.In(s.Now()) {
		s.mu.Unlock()
		return 0, err
	}
	if err := writeJSON(s.path("held.json"), []Event{}); err != nil {
		s.mu.Unlock()
		return 0, err
	}
	s.mu.Unlock()
	n := Digest(held)
	reached, err := s.deliver(ctx, n, false)
	return n.Count, errors.Join(err, s.markSent(reached, held...))
}

// Send delivers n now on both channels, past mutes and quiet hours (the settings test).
func (s *Sender) Send(ctx context.Context, n Notice) error {
	_, err := s.deliver(ctx, n, false)
	return err
}

// Digest folds held events into one notice. One event keeps its own link.
func Digest(held []Event) Notice {
	if len(held) == 1 {
		e := held[0]
		return Notice{Kind: e.Kind, Title: e.Title, Tag: e.Ref, URL: e.URL, Count: 1}
	}
	return Notice{Kind: "digest", Title: fmt.Sprintf("%d things waited during quiet hours", len(held)), Tag: "digest", URL: "/inbox", Count: len(held)}
}

// Payload is the JSON the service worker reads.
func Payload(n Notice) ([]byte, error) {
	if r := []rune(n.Title); len(r) > titleMax {
		n.Title = string(r[:titleMax-1]) + "…"
	}
	raw, err := json.Marshal(n)
	if err == nil && len(raw) > MaxPayload {
		err = fmt.Errorf("payload %d bytes, max %d", len(raw), MaxPayload)
	}
	return raw, err
}

// deliver sends n to every stored device and to ntfy, and reports how many took it. A gone device is
// forgotten.
func (s *Sender) deliver(ctx context.Context, n Notice, urgent bool) (int, error) {
	raw, err := Payload(n)
	if err != nil {
		return 0, err
	}
	subs, err := s.Subscriptions()
	if err != nil {
		return 0, err
	}
	reached := 0
	var errs []error
	for _, sub := range subs {
		err := s.keys.sendWeb(ctx, s.Client, sub, s.Cfg.Contact, raw, urgent, s.Now())
		if err == nil {
			reached++
		}
		if errors.Is(err, ErrGone) {
			s.mu.Lock()
			_, err = s.drop(sub.Endpoint)
			s.mu.Unlock()
			s.Logf("push: dropped a gone device %s", sub.Device)
		}
		if err != nil {
			errs = append(errs, err)
		}
	}
	if err := s.sendNtfy(ctx, n, urgent); err != nil {
		errs = append(errs, err)
	} else if s.Cfg.NtfyServer != "" && s.Cfg.NtfyTopic != "" {
		reached++
	}
	return reached, errors.Join(errs...)
}

// sendNtfy posts n to the ntfy topic; off when no server or topic is set.
func (s *Sender) sendNtfy(ctx context.Context, n Notice, urgent bool) error {
	if s.Cfg.NtfyServer == "" || s.Cfg.NtfyTopic == "" {
		return nil
	}
	raw, _ := Payload(n) // capped title
	var p Notice
	_ = json.Unmarshal(raw, &p)
	u := strings.TrimRight(s.Cfg.NtfyServer, "/") + "/" + s.Cfg.NtfyTopic
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u, strings.NewReader(p.Title))
	if err != nil {
		return err
	}
	req.Header.Set("Title", "CR-0W")
	req.Header.Set("Tags", p.Kind)
	req.Header.Set("Priority", map[bool]string{true: "high", false: "default"}[urgent])
	if s.Cfg.NestURL != "" {
		req.Header.Set("Click", strings.TrimRight(s.Cfg.NestURL, "/")+p.URL)
	}
	if s.Cfg.NtfyToken != "" {
		req.Header.Set("Authorization", "Bearer "+s.Cfg.NtfyToken)
	}
	resp, err := s.Client.Do(req)
	if err != nil {
		return err
	}
	resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("ntfy %d", resp.StatusCode)
	}
	return nil
}
