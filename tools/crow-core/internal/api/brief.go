package api

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

// Brief card of Nest Home (item_365): the prepared brief ritual, the run receipts since the
// owner last closed the card ("since you were away"), and today's daily draft. bin/crow-ritual
// writes the ritual files (`<Rituals>/<YYYY-MM-DD> <name>.md`); crow-routine writes the receipts.

// BriefSeenName is the state file holding the brief the owner closed with "Done for today".
const BriefSeenName = "brief-seen.json"

// RitualDoc is one saved ritual output.
type RitualDoc struct {
	Name   string `json:"name"`
	Path   string `json:"path"`
	At     string `json:"at"`
	Status string `json:"status"`
	Title  string `json:"title"`
	Text   string `json:"text"` // body without front matter
}

// Receipt is one line of local/state/receipts.jsonl (bin/crow_receipts.py).
type Receipt struct {
	Job     string `json:"job"`
	Result  string `json:"result"`
	Started string `json:"started,omitempty"`
	Ended   string `json:"ended"`
	Summary string `json:"summary,omitempty"`
}

// BriefCard is GET /api/brief.
type BriefCard struct {
	Brief *RitualDoc `json:"brief"`
	Daily *RitualDoc `json:"daily"`
	Away  []Receipt  `json:"away"`
	Since string     `json:"since"` // start of the away window
	Done  string     `json:"done"`  // `at` of the brief the owner closed; "" none
	Show  bool       `json:"show"`  // today's brief is not closed yet: the card goes on top
}

type briefSeen struct {
	Brief string `json:"brief"` // the closed brief's `at`
	At    string `json:"at"`    // when the owner closed it
}

var ritualName = regexp.MustCompile(`^[a-z][a-z0-9-]{0,30}$`)

// awayMax caps the receipts the card lists.
const awayMax = 40

func (s *Server) routeBrief(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/brief", s.briefCard)
	mux.HandleFunc("POST /api/brief/done", s.briefDone)
	mux.HandleFunc("PUT /api/rituals/{name}", s.ritualSave)
	mux.HandleFunc("POST /api/rituals/{name}/approve", s.ritualApprove)
}

// latestRitual returns the newest saved output of a ritual, nil when there is none.
func latestRitual(dir, name string) (*RitualDoc, error) {
	if dir == "" {
		return nil, nil
	}
	files, err := filepath.Glob(filepath.Join(dir, "* "+name+".md"))
	if err != nil || len(files) == 0 {
		return nil, err
	}
	sort.Strings(files) // date-prefixed names sort by day
	p := files[len(files)-1]
	b, err := os.ReadFile(p)
	if err != nil {
		return nil, err
	}
	fm := frontMatter(string(b))
	body := bodyOf(string(b))
	title, _ := headOf(string(b))
	return &RitualDoc{Name: name, Path: p, At: fm["at"], Status: fm["status"], Title: title, Text: body}, nil
}

// bodyOf drops the front matter block.
func bodyOf(s string) string {
	if !strings.HasPrefix(s, "---\n") {
		return s
	}
	if i := strings.Index(s[4:], "\n---\n"); i >= 0 {
		return strings.TrimLeft(s[4+i+5:], "\n")
	}
	return s
}

// setFrontMatter replaces or adds keys in the front matter, keeping the other lines.
func setFrontMatter(s string, kv map[string]string) string {
	head, body := "", s
	if strings.HasPrefix(s, "---\n") {
		if i := strings.Index(s[4:], "\n---\n"); i >= 0 {
			head, body = s[4:4+i], s[4+i+5:]
		}
	}
	lines := []string{}
	for _, l := range strings.Split(head, "\n") {
		k, _, _ := strings.Cut(l, ":")
		if _, ok := kv[strings.TrimSpace(k)]; ok || l == "" {
			continue
		}
		lines = append(lines, l)
	}
	keys := make([]string, 0, len(kv))
	for k := range kv {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		v := kv[k]
		if strings.ContainsAny(v, ":#\"") {
			q, _ := json.Marshal(v)
			v = string(q)
		}
		lines = append(lines, k+": "+v)
	}
	return "---\n" + strings.Join(lines, "\n") + "\n---\n" + strings.TrimLeft(body, "\n")
}

func readReceipts(path string, since time.Time) []Receipt {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()
	out := []Receipt{}
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 64*1024), 1024*1024)
	for sc.Scan() {
		var r Receipt
		if json.Unmarshal(sc.Bytes(), &r) != nil || r.Job == "" {
			continue
		}
		t, err := time.Parse(time.RFC3339, r.Ended)
		if err != nil || t.Before(since) {
			continue
		}
		out = append(out, r)
	}
	// newest first, capped
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 {
		out[i], out[j] = out[j], out[i]
	}
	if len(out) > awayMax {
		out = out[:awayMax]
	}
	return out
}

func (s *Server) readSeen() briefSeen {
	var b briefSeen
	if s.o.StateDir == "" {
		return b
	}
	if raw, err := os.ReadFile(filepath.Join(s.o.StateDir, BriefSeenName)); err == nil {
		_ = json.Unmarshal(raw, &b)
	}
	return b
}

// BuildBriefCard assembles the card. Today's brief shows on top until the owner closes it;
// the away window starts when the owner last closed a brief, else 24 hours back.
func (s *Server) BuildBriefCard() (BriefCard, error) {
	now := s.o.Now()
	card := BriefCard{Away: []Receipt{}}
	var err error
	if card.Brief, err = latestRitual(s.o.Rituals, "brief"); err != nil {
		return card, err
	}
	if card.Daily, err = latestRitual(s.o.Rituals, "daily"); err != nil {
		return card, err
	}
	today := now.Format("2006-01-02")
	if card.Daily != nil && !strings.HasPrefix(filepath.Base(card.Daily.Path), today) {
		card.Daily = nil // an old draft is stale: the next daily ritual prepares a new one
	}
	seen := s.readSeen()
	card.Done = seen.Brief
	since := now.Add(-24 * time.Hour)
	if t, err := time.Parse(time.RFC3339, seen.At); err == nil && t.After(since) {
		since = t
	}
	card.Since = since.Format(time.RFC3339)
	if s.o.StateDir != "" {
		if away := readReceipts(filepath.Join(s.o.StateDir, "receipts.jsonl"), since); away != nil {
			card.Away = away
		}
	}
	b := card.Brief
	card.Show = b != nil && strings.HasPrefix(filepath.Base(b.Path), today) && b.At != seen.Brief
	return card, nil
}

func (s *Server) briefCard(w http.ResponseWriter, _ *http.Request) {
	card, err := s.BuildBriefCard()
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, card)
}

// BriefDone is the body of POST /api/brief/done.
type BriefDone struct {
	At string `json:"at"` // the brief's `at`, as GET /api/brief gave it
}

func (s *Server) briefDone(w http.ResponseWriter, r *http.Request) {
	var b BriefDone
	if !decode(w, r, &b, false) {
		return
	}
	if s.o.StateDir == "" {
		fail(w, http.StatusServiceUnavailable, "no state dir")
		return
	}
	seen := briefSeen{Brief: b.At, At: s.o.Now().Format(time.RFC3339)}
	raw, _ := json.Marshal(seen)
	if err := writeFileAtomic(filepath.Join(s.o.StateDir, BriefSeenName), raw); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "done": seen.Brief})
}

// RitualText is the body of PUT /api/rituals/{name}.
type RitualText struct {
	Text string `json:"text"`
}

// todayRitual returns today's draft of a ritual or writes the error reply.
func (s *Server) todayRitual(w http.ResponseWriter, name string) *RitualDoc {
	if !ritualName.MatchString(name) {
		fail(w, http.StatusBadRequest, "bad ritual name")
		return nil
	}
	doc, err := latestRitual(s.o.Rituals, name)
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return nil
	}
	if doc == nil || !strings.HasPrefix(filepath.Base(doc.Path), s.o.Now().Format("2006-01-02")) {
		fail(w, http.StatusNotFound, "no "+name+" prepared today")
		return nil
	}
	if doc.Status != "draft" {
		fail(w, http.StatusConflict, name+" is "+doc.Status+", not a draft")
		return nil
	}
	return doc
}

func (s *Server) ritualSave(w http.ResponseWriter, r *http.Request) {
	var b RitualText
	if !decodeN(w, r, &b, false, 256*1024) {
		return
	}
	if strings.TrimSpace(b.Text) == "" {
		fail(w, http.StatusBadRequest, "text: required")
		return
	}
	doc := s.todayRitual(w, r.PathValue("name"))
	if doc == nil {
		return
	}
	raw, err := os.ReadFile(doc.Path)
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	out := setFrontMatter(string(raw), map[string]string{"edited": s.o.Now().Format(time.RFC3339)})
	out = out[:len(out)-len(bodyOf(out))] + strings.TrimSpace(b.Text) + "\n"
	if err := writeFileAtomic(doc.Path, []byte(out)); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "path": doc.Path})
}

// hubProject is the registry project whose path is the crow home.
func (s *Server) hubProject() (string, error) {
	m, err := s.live("projects")
	if err != nil {
		return "", err
	}
	home := filepath.Clean(s.o.Home)
	for _, p := range rows(m, "projects") {
		if home != "." && filepath.Clean(str(p, "path")) == home {
			return str(p, "name"), nil
		}
	}
	return "", errors.New("no registry project at the crow home")
}

// ritualApprove marks today's draft approved and opens a hub session that posts it with the
// ritual's own skill. The owner's click is the approval; the skill still runs its own checks.
func (s *Server) ritualApprove(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	doc := s.todayRitual(w, name)
	if doc == nil {
		return
	}
	hub, err := s.hubProject()
	if err != nil {
		liveFail(w, err, http.StatusServiceUnavailable)
		return
	}
	raw, err := os.ReadFile(doc.Path)
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	now := s.o.Now().Format(time.RFC3339)
	if err := writeFileAtomic(doc.Path, []byte(setFrontMatter(string(raw),
		map[string]string{"status": "approved", "approved": now}))); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	prompt := fmt.Sprintf("/%s Post the prepared draft in %q as it is. The owner read and approved this exact text in Nest at %s: that is the approval to post it. Then set `status: posted` in its front matter.",
		name, doc.Path, now)
	ev := LiveAction{Action: "start", Target: hub, Text: prompt, Project: hub}
	s.runAction(w, ev, []string{"CROW_TERMINAL=headless"}, "crow", "term", "--on-busy", "allow", hub, prompt)
	go s.Refresh("dispatch")
}

// writeFileAtomic writes through a temp file and a rename, so a reader never sees half a file.
func writeFileAtomic(path string, b []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
