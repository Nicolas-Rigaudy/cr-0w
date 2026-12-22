package autopilot

// Item gates (item_524). crow_gate.py reads `> Gate:` and holds owner and unknown values.
//
//	unattended  starts like before
//	prep        does all it can, writes its questions last and parks with its branch. All the
//	            questions found in one tick go out as one Inbox doc. The answer starts the next
//	            round on the same branch, at the head of the project's belt.
//	live        waits for the owner in Nest, asks once "While you're here", starts on a yes
//	owner       never starts

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// Gate values.
const (
	GateUnattended = "unattended"
	GatePrep       = "prep"
	GateLive       = "live"
	GateOwner      = "owner"
)

const (
	// OwnerWindow is how long after the owner's last Nest action a live item may still start.
	OwnerWindow = 15 * time.Minute
	// liveAgain is how long a live item stays quiet after the owner said not now.
	liveAgain = 12 * time.Hour
	// settled is the age of a questions file taken as fully written.
	settled = time.Minute
)

// AskDoc is one Inbox ask: the merged questions of prep items (Attach), or a live item's row.
type AskDoc struct {
	Project, Title, Summary, Question string
	Attach                            []string
	Options                           []AskOption
	Recommend                         int
}

// AskOption is one choice of an AskDoc.
type AskOption struct{ Label, Why string }

// AskReply is where an ask stands: open, answered or dropped.
type AskReply struct {
	State, Text string
	Picks       []int
}

// Parked states.
const (
	stRunning  = "running"  // a round runs, or ended without a question
	stAsked    = "asked"    // the ask is in the Inbox
	stAnswered = "answered" // the answer waits for a slot
	stDropped  = "dropped"  // the owner dropped the ask
	stLater    = "later"    // live: not now
)

// parked is the record of one prep or live item, in parked.json.
type parked struct {
	Project string `json:"project"`
	Ref     string `json:"ref"`
	Title   string `json:"title,omitempty"`
	Gate    string `json:"gate"`
	State   string `json:"state"`
	Round   int    `json:"round,omitempty"` // prep: the round that runs or asked last
	Ask     string `json:"ask,omitempty"`
	Asked   string `json:"asked,omitempty"`
	Answer  string `json:"answer,omitempty"`
}

func key(project, ref string) string { return project + "/" + ref }

func (s Store) dir() string { return filepath.Dir(s.Decisions) }

func (s Store) parkedFile() string { return filepath.Join(s.dir(), "parked.json") }

// prepDir holds the questions and answers of an item, outside its worktree so none is committed.
func (s Store) prepDir(project, ref string) string {
	return filepath.Join(s.dir(), "prep", project, ref)
}

func questionsFile(round int) string { return fmt.Sprintf("questions.v%d.md", round) }
func answersFile(round int) string   { return fmt.Sprintf("answers.v%d.md", round) }

func (s Store) loadParked() (map[string]*parked, error) {
	out := map[string]*parked{}
	b, err := os.ReadFile(s.parkedFile())
	if errors.Is(err, os.ErrNotExist) {
		return out, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, &out); err != nil {
		return nil, fmt.Errorf("%s: %w", s.parkedFile(), err)
	}
	return out, nil
}

func (s Store) saveParked(ps map[string]*parked) error {
	b, err := json.MarshalIndent(ps, "", "  ")
	if err != nil {
		return err
	}
	return writeFile(s.parkedFile(), append(b, '\n'))
}

func writeFile(path string, b []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// Touch records that the owner acted in Nest at t, at most every 30 seconds.
func (s Store) Touch(t time.Time) error {
	if last := s.OwnerSeen(); !last.IsZero() && t.Sub(last) < 30*time.Second {
		return nil
	}
	return writeFile(filepath.Join(s.dir(), "owner-seen"), []byte(t.UTC().Format(time.RFC3339)+"\n"))
}

// OwnerSeen is the owner's last action in Nest, zero when unknown.
func (s Store) OwnerSeen() time.Time {
	b, _ := os.ReadFile(filepath.Join(s.dir(), "owner-seen"))
	t, _ := time.Parse(time.RFC3339, strings.TrimSpace(string(b)))
	return t
}

func (s Store) ownerHere(now time.Time) bool {
	seen := s.OwnerSeen()
	return !seen.IsZero() && now.Sub(seen) < OwnerWindow
}

// label is the dispatch label of a round: each has its own, so landing can tell them apart.
func label(ref string, round int) string {
	l := "autopilot-" + ref
	if round > 1 {
		l += fmt.Sprintf("-r%d", round)
	}
	return l
}

// Unfinished tells whether the run with this label left a prep item with work to do: an
// earlier round, or one that asked. Its branch is not ready for main.
func (s Store) Unfinished(project, runLabel string) (bool, error) {
	ps, err := s.loadParked()
	if err != nil {
		return true, err
	}
	for _, p := range ps {
		if p.Project != project || p.Gate != GatePrep {
			continue
		}
		for r := 1; r <= p.Round; r++ {
			if label(p.Ref, r) == runLabel {
				_, err := os.Stat(filepath.Join(s.prepDir(p.Project, p.Ref), questionsFile(r)))
				return r < p.Round || p.State != stRunning || err == nil, nil
			}
		}
	}
	return false, nil
}

// refresh reads the answer of each asked item into ps. It writes nothing.
func refresh(ps map[string]*parked, d Deps) error {
	if d.AskState == nil {
		return nil
	}
	replies := map[string]AskReply{}
	for _, p := range ps {
		if p.State != stAsked {
			continue
		}
		r, ok := replies[p.Ask]
		if !ok {
			var err error
			if r, err = d.AskState(p.Ask); err != nil {
				return fmt.Errorf("ask %s: %w", p.Ask, err)
			}
			replies[p.Ask] = r
		}
		switch {
		case r.State == "answered" && p.Gate == GateLive && (len(r.Picks) != 1 || r.Picks[0] != 1):
			p.State = stLater
		case r.State == "answered":
			p.State, p.Answer = stAnswered, r.Text
		case r.State == "dropped" && p.Gate == GateLive:
			p.State = stLater
		case r.State == "dropped":
			p.State = stDropped
		}
	}
	return nil
}

// collect posts the questions written since the last tick as one ask for all their items.
func collect(st Store, d Deps, ps map[string]*parked) error {
	if d.PostAsk == nil {
		return nil
	}
	now := d.Now()
	var found []*parked
	for _, p := range ps {
		if p.Gate != GatePrep || p.State != stRunning {
			continue
		}
		fi, err := os.Stat(filepath.Join(st.prepDir(p.Project, p.Ref), questionsFile(p.Round)))
		if err == nil && fi.Size() > 0 && now.Sub(fi.ModTime()) >= settled {
			found = append(found, p)
		}
	}
	if len(found) == 0 {
		return nil
	}
	sort.Slice(found, func(i, j int) bool {
		return key(found[i].Project, found[i].Ref) < key(found[j].Project, found[j].Ref)
	})
	var doc strings.Builder
	var names, attach []string
	project := found[0].Project
	doc.WriteString("# Questions from prepared items\n\nName the item and the question number in each answer.\n")
	for _, p := range found {
		dir := st.prepDir(p.Project, p.Ref)
		b, err := os.ReadFile(filepath.Join(dir, questionsFile(p.Round)))
		if err != nil {
			return err
		}
		fmt.Fprintf(&doc, "\n## %s, %s: %s\n\n%s\n", p.Project, p.Ref, p.Title, strings.TrimSpace(string(b)))
		names = append(names, p.Project+" "+itemNum.FindString(p.Ref))
		pics, _ := filepath.Glob(filepath.Join(dir, fmt.Sprintf("v%d-*.png", p.Round)))
		attach = append(attach, pics...)
		if p.Project != project {
			project = "" // the doc spans projects
		}
	}
	dir := d.DocDir
	if dir == "" {
		dir = filepath.Join(st.dir(), "prep")
	}
	path := filepath.Join(dir, now.Format("2006-01-02 150405")+" Prep questions.md")
	if err := writeFile(path, []byte(doc.String())); err != nil {
		return err
	}
	id, err := d.PostAsk(AskDoc{
		Project: project,
		Title:   fmt.Sprintf("Prepared items need answers: %d", len(found)),
		Summary: "Autopilot did what it could on " + strings.Join(names, ", ") +
			" and parked each one on its branch. The attached doc holds every question. Each item goes on with your answer. File: " + path,
		Question: "What are your answers to the questions in the attached doc?",
		Attach:   append([]string{path}, attach...),
	})
	if err != nil {
		return err
	}
	for _, p := range found {
		p.State, p.Ask, p.Asked = stAsked, id, now.UTC().Format(time.RFC3339)
	}
	return st.saveParked(ps)
}

// offerLive asks for the project's first live item that waits for a yes, one open row at a
// time, while the owner is in Nest.
func offerLive(st Store, d Deps, project string, items []Item, started map[string]bool, ps map[string]*parked) error {
	if d.PostAsk == nil || !st.ownerHere(d.Now()) {
		return nil
	}
	for _, p := range ps {
		if p.Project == project && p.Gate == GateLive && p.State == stAsked {
			return nil
		}
	}
	for _, it := range items {
		if it.Project != project || it.Gate != GateLive || len(it.Held) > 0 || started[key(project, it.Ref)] {
			continue
		}
		if p := ps[key(project, it.Ref)]; p != nil && p.Gate == GateLive &&
			(p.State != stLater || !again(p, d.Now())) {
			continue
		}
		id, err := d.PostAsk(AskDoc{
			Project:  project,
			Title:    "While you're here: start " + itemNum.FindString(it.Ref) + "?",
			Summary:  it.Title + ". This item needs you at the screen. It starts in the background and asks you through the Inbox.",
			Question: "Start " + it.Ref + " now?",
			Options: []AskOption{
				{"Start now", "You are in Nest and the item has nothing else to wait for."},
				{"Not now", "The item waits. The question comes back after 12 hours, while you are in Nest."},
			},
			Recommend: 1,
		})
		if err != nil {
			return err
		}
		ps[key(project, it.Ref)] = &parked{Project: project, Ref: it.Ref, Title: it.Title, Gate: GateLive,
			State: stAsked, Ask: id, Asked: d.Now().UTC().Format(time.RFC3339)}
		return st.saveParked(ps)
	}
	return nil
}

func again(p *parked, now time.Time) bool {
	t, err := time.Parse(time.RFC3339, p.Asked)
	return err != nil || now.Sub(t) >= liveAgain
}

// verdict says what the item's gate allows: head (an answered item goes first), or why it waits.
// Both empty: it starts in belt order.
func verdict(st Store, it Item, p *parked, started bool, now time.Time) (head bool, wait []string) {
	if p != nil && p.Gate != it.Gate {
		p = nil // the gate changed since: the new one decides
	}
	if it.Gate == GatePrep && p != nil && p.State != stRunning {
		// Its own branch is the one the next round goes on with.
		own := "own work on unlanded branch mission/" + Worktree(it.Ref)
		for _, h := range it.Held {
			if h != own {
				wait = append(wait, h)
			}
		}
		switch p.State {
		case stAsked:
			wait = append(wait, "prep: waits for the answer to ask "+p.Ask)
		case stDropped:
			wait = append(wait, "prep: its ask was dropped")
		}
		return len(wait) == 0, wait
	}
	if started {
		return false, []string{"autopilot started it already"}
	}
	if len(it.Held) > 0 {
		return false, it.Held
	}
	switch it.Gate {
	case "", GateUnattended, GatePrep:
		return false, nil
	case GateLive:
		switch {
		case p == nil:
			return false, []string{"live: asks once you are in Nest"}
		case p.State == stAsked:
			return false, []string{"live: waits for your yes on ask " + p.Ask}
		case p.State == stLater:
			return false, []string{"live: you said not now"}
		case !st.ownerHere(now):
			return false, []string{"live: starts when you are in Nest"}
		}
		return true, nil
	case GateOwner:
		return false, []string{"owner gate"}
	}
	return false, []string{"unknown gate: " + it.Gate}
}

// gatePrompt adds what the gate asks of the run, "" for an unattended item. The owner's words
// stay in a file: the prompt only names it.
func gatePrompt(st Store, it Item, p *parked, round int) (string, error) {
	dir := st.prepDir(it.Project, it.Ref)
	switch it.Gate {
	case GateLive:
		ans := filepath.Join(dir, "yes.md")
		if err := writeFile(ans, []byte(p.Answer+"\n")); err != nil {
			return "", err
		}
		return "\nThis item needs the owner at the screen, and the owner said yes to it now. Their words: " + ans + "\n" +
			"Ask through the Inbox (`crow ask post`, then `crow ask wait <id>`) at each step that needs their eyes.\n", nil
	case GatePrep:
	default:
		return "", nil
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	var b strings.Builder
	if round > 1 {
		ans := filepath.Join(dir, answersFile(round-1))
		if err := writeFile(ans, []byte(p.Answer+"\n")); err != nil {
			return "", err
		}
		fmt.Fprintf(&b, "\nThis is round %d. The branch holds the earlier work: go on from it, never start over.\n"+
			"Your questions were in %s. The owner's answer is in %s; it may also cover other items.\n",
			round, filepath.Join(dir, questionsFile(round-1)), ans)
	}
	fmt.Fprintf(&b, `
This item may need answers from the owner. Do every step that does not depend on one, and commit it.
Never wait for a reply. When questions remain, write them all to %s as your very last step, then end the run.
Number them. Give each its context, the options with a reason, and your recommendation.
Pictures for a question go next to that file as v%d-<name>.png.
Without an open question, do not create the file and finish the item.
`, filepath.Join(dir, questionsFile(round)), round)
	return b.String(), nil
}
