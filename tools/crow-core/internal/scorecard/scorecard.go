// Package scorecard counts work per project and kind over a time window (item_496): how many
// units ran, how they ended, what they cost, and how often the owner corrected them. A kind
// under the thresholds of local/policy.yaml is flagged.
//
// A unit is a mission with its runs (item_494), or a run without a mission together with the
// runs that resume or continue it. It belongs to every window in which one of its runs started;
// cost and corrections count only what falls in the window, the outcome is the unit's present one.
package scorecard

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"crow-core/contract"
	"crow-core/internal/eventlog"

	"gopkg.in/yaml.v3"
)

// PolicyFile is where the thresholds live, under CROW_HOME.
const PolicyFile = "local/policy.yaml"

// Unlabelled is the kind of a run dispatched before the ledger kept one.
const Unlabelled = "unlabelled"

// Correction sources.
const (
	Dig       = "dig"        // the owner asked to dig deeper
	Answer    = "answer"     // an answer after round 1 that started another round
	ReviewFix = "review_fix" // a run fixed what a review found on the unit's branch
	Retro     = "retro"      // the nightly retro counted corrections in the run's session
)

// Rule is when a kind needs work.
type Rule struct {
	Off        bool    // no Inbox note; the endpoint still flags
	MinUnits   int     // fewer units flag nothing
	MinSuccess float64 // a lower success rate flags
	MaxRounds  float64 // higher mean rounds flag
}

// DefaultRule is 3 units, 60% and 2 rounds.
var DefaultRule = Rule{MinUnits: 3, MinSuccess: 0.6, MaxRounds: 2}

// LoadRule reads the kind_scorecard block of the policy file. A missing file, block or key keeps
// the default. A bad value returns the default with the error.
func LoadRule(path string) (Rule, error) {
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return DefaultRule, nil
	}
	if err != nil {
		return DefaultRule, err
	}
	var f struct {
		Card struct {
			Off        bool     `yaml:"off"`
			MinUnits   *int     `yaml:"min_units"`
			MinSuccess *float64 `yaml:"min_success"`
			MaxRounds  *float64 `yaml:"max_rounds"`
		} `yaml:"kind_scorecard"`
	}
	if err := yaml.Unmarshal(b, &f); err != nil {
		return DefaultRule, fmt.Errorf("%s: %w", path, err)
	}
	r := DefaultRule
	r.Off = f.Card.Off
	if v := f.Card.MinUnits; v != nil {
		r.MinUnits = *v
	}
	if v := f.Card.MinSuccess; v != nil {
		r.MinSuccess = *v
	}
	if v := f.Card.MaxRounds; v != nil {
		r.MaxRounds = *v
	}
	if r.MinUnits < 1 || r.MinSuccess < 0 || r.MinSuccess > 1 || r.MaxRounds < 1 {
		return DefaultRule, fmt.Errorf("%s: kind_scorecard: want min_units and max_rounds of 1 or more and min_success from 0 to 1", path)
	}
	return r, nil
}

// Run is one row of `crow-runs history`.
type Run struct {
	ID        string   `json:"run_id"`
	Project   string   `json:"project"`
	Mission   string   `json:"mission"`
	Kind      string   `json:"kind"`
	Status    string   `json:"status"` // crow-runs run_state, running, lost, or unknown (older than cdx was asked for)
	Started   string   `json:"started_at"`
	CostUSD   *float64 `json:"cost_usd"`
	Session   string   `json:"session_id"`
	Branch    string   `json:"branch"`
	Resumes   string   `json:"resumes"`
	Continues string   `json:"continues"`
}

// Input is everything one card is built from.
type Input struct {
	Project  string // empty: every project
	From, To time.Time
	Missions []contract.Mission
	Events   func(mission string) ([]contract.Event, error)
	Runs     []Run
	Retro    map[string]int // corrections by session id
	Rule     Rule
}

// Kind is the count of one kind in one project.
type Kind struct {
	Project     string         `json:"project"`
	Kind        string         `json:"kind"`
	Count       int            `json:"count"` // units
	Runs        int            `json:"runs"`  // runs started in the window
	Done        int            `json:"done"`
	Failed      int            `json:"failed"`
	Abandoned   int            `json:"abandoned"`
	Open        int            `json:"open"`
	Unknown     int            `json:"unknown"`      // ended too long ago to tell how
	SuccessRate *float64       `json:"success_rate"` // done over done, failed and abandoned; null when none ended
	CostUSD     float64        `json:"cost_usd"`
	MeanCostUSD *float64       `json:"mean_cost_usd"` // per unit with a known cost
	MeanRounds  *float64       `json:"mean_rounds"`   // over missions; a plain run has no rounds
	Corrections int            `json:"corrections"`
	Sources     map[string]int `json:"correction_sources"` // corrections by source, only the sources that counted
	NeedsWork   bool           `json:"needs_work"`
	Why         string         `json:"why,omitempty"`

	costed, rounds, rounded int
}

// Card is the answer of GET /api/state/kinds.
type Card struct {
	Project string `json:"project,omitempty"`
	Week    string `json:"week,omitempty"`
	From    string `json:"from"`
	To      string `json:"to"`
	Kinds   []Kind `json:"kinds"`
	// UnmatchedFixes are review-fix runs whose branch has no earlier build in the ledger.
	UnmatchedFixes int `json:"unmatched_fixes"`
}

type unit struct {
	project, kind string
	mission       *contract.Mission
	runs          []Run // every run of the unit, oldest first
	inWindow      int
	sources       map[string]int
}

// Build counts the window.
func Build(in Input) (Card, error) {
	c := Card{Project: in.Project, From: in.From.Format(time.RFC3339), To: in.To.Format(time.RFC3339), Kinds: []Kind{}}
	runs := slices.Clone(in.Runs)
	slices.SortStableFunc(runs, func(a, b Run) int { return at(a.Started).Compare(at(b.Started)) })
	units, byRun := group(in.Missions, runs)
	within := func(ts string) bool { t := at(ts); return !t.Before(in.From) && t.Before(in.To) }

	for _, u := range units {
		for _, r := range u.runs {
			if within(r.Started) {
				u.inWindow++
			}
		}
		if u.inWindow == 0 || u.mission == nil {
			continue
		}
		evs, err := in.Events(u.mission.ID)
		if err != nil {
			return c, fmt.Errorf("mission %s: %w", u.mission.ID, err)
		}
		answers(u, evs, within)
	}
	for _, f := range fixes(runs, byRun) {
		if !within(f.fix.Started) || in.Project != "" && f.fix.Project != in.Project {
			continue
		}
		if f.of == nil {
			c.UnmatchedFixes++
			continue
		}
		byRun[f.of.ID].sources[ReviewFix]++
	}
	told := map[string]bool{} // a resumed session is one conversation
	for _, r := range runs {
		if n := in.Retro[r.Session]; n > 0 && r.Session != "" && !told[r.Session] && within(r.Started) {
			told[r.Session] = true
			byRun[r.ID].sources[Retro] += n
		}
	}

	rows := map[[2]string]*Kind{}
	for _, u := range units {
		if in.Project != "" && u.project != in.Project || u.inWindow == 0 && len(u.sources) == 0 {
			continue
		}
		key := [2]string{u.project, u.kind}
		k := rows[key]
		if k == nil {
			k = &Kind{Project: u.project, Kind: u.kind, Sources: map[string]int{}}
			rows[key] = k
		}
		k.add(u, within)
	}
	for _, k := range rows {
		k.finish(in.Rule)
		c.Kinds = append(c.Kinds, *k)
	}
	slices.SortFunc(c.Kinds, func(a, b Kind) int {
		return cmp.Or(strings.Compare(a.Project, b.Project), strings.Compare(a.Kind, b.Kind))
	})
	return c, nil
}

// group makes the units and the unit of each run. runs is sorted, oldest first.
func group(missions []contract.Mission, runs []Run) ([]*unit, map[string]*unit) {
	byID := map[string]*contract.Mission{}
	for i := range missions {
		byID[missions[i].ID] = &missions[i]
	}
	var units []*unit
	ofMission, byRun := map[string]*unit{}, map[string]*unit{}
	add := func(u *unit) *unit {
		u.sources = map[string]int{}
		units = append(units, u)
		return u
	}
	for _, r := range runs {
		var u *unit
		if m := byID[r.Mission]; m != nil {
			if u = ofMission[m.ID]; u == nil {
				u = add(&unit{project: m.Project, kind: m.Kind, mission: m})
				ofMission[m.ID] = u
			}
		} else if u = byRun[cmp.Or(r.Resumes, r.Continues)]; u == nil || u.mission != nil {
			u = add(&unit{project: r.Project, kind: cmp.Or(r.Kind, Unlabelled)})
		}
		u.runs = append(u.runs, r)
		byRun[r.ID] = u
	}
	// A run the store knows and the ledger lost still counts.
	for i := range missions {
		m := &missions[i]
		for _, r := range m.Runs {
			if byRun[r.Run] != nil {
				continue
			}
			u := ofMission[m.ID]
			if u == nil {
				u = add(&unit{project: m.Project, kind: m.Kind, mission: m})
				ofMission[m.ID] = u
			}
			u.runs = append(u.runs, Run{ID: r.Run, Project: m.Project, Mission: m.ID, Started: r.Started})
			byRun[r.Run] = u
		}
	}
	return units, byRun
}

var answerFile = regexp.MustCompile(`^answers\.v(\d+)\.md$`)

// changeVerbs queue the mission again with the owner's words (mission.Verbs, mission.ReplyOpen).
// go, ok and approve accept; no and abandon cancel.
var changeVerbs = []string{"answer", "pick", "msg", "change"}

// answers counts the digs, and one correction per round after the first whose answers started
// another round. The resume-cap question changes nothing.
func answers(u *unit, evs []contract.Event, within func(string) bool) {
	last := 0
	for _, e := range evs {
		var d contract.RunStartData
		if e.Type == "run_start" && json.Unmarshal(e.Data, &d) == nil {
			last = max(last, d.Version)
		}
	}
	changed := map[int]bool{}
	for _, e := range evs {
		var d contract.AnswerData
		if e.Type != "answer" || !within(e.TS) || json.Unmarshal(e.Data, &d) != nil {
			continue
		}
		if d.Item != nil && strings.HasSuffix(*d.Item, "/resume-cap") {
			continue
		}
		if d.Verb == "dig" {
			u.sources[Dig]++
			continue
		}
		m := answerFile.FindStringSubmatch(filepath.Base(d.File))
		if m == nil || !slices.Contains(changeVerbs, d.Verb) {
			continue
		}
		if v, _ := strconv.Atoi(m[1]); v > 1 && v < last && !changed[v] {
			changed[v] = true
			u.sources[Answer]++
		}
	}
}

type fixed struct{ fix, of *Run }

// fixes finds the runs that fix what a review found: a review-fix run, or a build on a branch
// after a review of it. of is the first run that is neither on the same branch. The ledger calls
// the runs of a review-fix mission build: the kind of their unit tells.
func fixes(runs []Run, byRun map[string]*unit) []fixed {
	first, reviewed := map[[2]string]*Run{}, map[[2]string]bool{}
	fixing := map[*unit]bool{}
	var out []fixed
	for i := range runs {
		r := &runs[i]
		key := [2]string{r.Project, r.Branch}
		named := r.Branch != "" && r.Branch != "main" && r.Branch != "master"
		u := byRun[r.ID]
		reviewFix := r.Kind == "review-fix" || u.kind == "review-fix"
		switch {
		case reviewFix && fixing[u] && !reviewed[key]: // the same fix, resumed
		case r.Kind == "review" && !reviewFix:
			reviewed[key] = reviewed[key] || named
		case reviewFix || r.Kind == "build" && named && reviewed[key]:
			f := fixed{fix: r}
			if named {
				f.of = first[key]
			}
			out = append(out, f)
			fixing[u] = true
			reviewed[key] = false // the next fix needs a new review: a resumed fix is the same round
		case named && first[key] == nil:
			first[key] = r
		}
	}
	return out
}

func (k *Kind) add(u *unit, within func(string) bool) {
	for s, n := range u.sources {
		k.Sources[s] += n
		k.Corrections += n
	}
	if u.inWindow == 0 {
		return // built before the window, corrected in it
	}
	k.Count++
	k.Runs += u.inWindow
	switch u.outcome() {
	case "done":
		k.Done++
	case "failed":
		k.Failed++
	case "abandoned":
		k.Abandoned++
	case "unknown":
		k.Unknown++
	default:
		k.Open++
	}
	known := false
	for _, r := range u.runs {
		if r.CostUSD != nil && within(r.Started) {
			k.CostUSD += *r.CostUSD
			known = true
		}
	}
	if known {
		k.costed++
	}
	if u.mission != nil && len(u.mission.Runs) > 0 {
		round := u.mission.Version
		for _, r := range u.mission.Runs {
			round = max(round, r.Version)
		}
		k.rounds += round
		k.rounded++
	}
}

// outcome is the mission's state, or that of the last run when core does not run the mission itself.
func (u *unit) outcome() string {
	if m := u.mission; m != nil {
		switch m.State {
		case "done", "failed":
			return m.State
		case "cancelled":
			return "abandoned"
		}
		if len(m.Runs) > 0 {
			return "open"
		}
	}
	switch s := u.runs[len(u.runs)-1].Status; s {
	case "done", "unknown":
		return s
	case "running":
		return "open"
	case "stopped", "lost":
		return "abandoned"
	case "":
		return "unknown"
	default: // failed, budget, stuck, limit
		return "failed"
	}
}

func (k *Kind) finish(r Rule) {
	ratio := func(a float64, n int) *float64 {
		if n == 0 {
			return nil
		}
		v := math.Round(a/float64(n)*100) / 100
		return &v
	}
	k.MeanCostUSD, k.MeanRounds = ratio(k.CostUSD, k.costed), ratio(float64(k.rounds), k.rounded)
	k.CostUSD = math.Round(k.CostUSD*100) / 100
	ended := k.Done + k.Failed + k.Abandoned
	k.SuccessRate = ratio(float64(k.Done), ended)
	if k.Count < r.MinUnits {
		return
	}
	var why []string
	// Compared unrounded: 59.6% is under 60%.
	if ended > 0 && float64(k.Done) < r.MinSuccess*float64(ended) {
		why = append(why, fmt.Sprintf("%d of %d ended well (%.0f%%, the floor is %.0f%%)", k.Done, ended, 100*float64(k.Done)/float64(ended), 100*r.MinSuccess))
	}
	if k.rounded > 0 && float64(k.rounds) > r.MaxRounds*float64(k.rounded) {
		why = append(why, fmt.Sprintf("%.1f rounds on average (the limit is %g)", float64(k.rounds)/float64(k.rounded), r.MaxRounds))
	}
	k.NeedsWork, k.Why = len(why) > 0, strings.Join(why, ", ")
}

// Events reads the event log of a mission under root.
func Events(root string) func(string) ([]contract.Event, error) {
	return func(id string) ([]contract.Event, error) {
		recs, err := eventlog.Read(eventlog.Path(root, id), 0)
		out := make([]contract.Event, len(recs))
		for i, r := range recs {
			out[i] = r.Event
		}
		return out, err
	}
}

var (
	retroSession = regexp.MustCompile(`^- session=(\S+)`)
	retroCount   = regexp.MustCompile(`^- signals:.*?\b(\d+) corrections\b`)
)

// RetroCorrections reads the corrections per session from the retro batches (bin/crow-retro)
// under the state dir. A session in several batches keeps its highest count.
func RetroCorrections(stateDir string) (map[string]int, error) {
	files, err := filepath.Glob(filepath.Join(stateDir, "retros", "batches", "*.md"))
	if err != nil {
		return nil, err
	}
	out := map[string]int{}
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			return nil, err
		}
		session := ""
		for _, l := range strings.Split(string(b), "\n") {
			if strings.HasPrefix(l, "### ") {
				session = ""
			} else if m := retroSession.FindStringSubmatch(l); m != nil {
				session = m[1]
			} else if m := retroCount.FindStringSubmatch(l); m != nil && session != "" {
				n, _ := strconv.Atoi(m[1])
				out[session] = max(out[session], n)
			}
		}
	}
	return out, nil
}

func at(s string) time.Time {
	t, _ := time.Parse(time.RFC3339, s)
	return t
}
