package mission

// AFK decisions as inbox rows (item_353).
//
// An AFK run leaves the decisions it paused on in local/state/afk/summary-<date>.json
// (projects[].decisions[{q, context, recommend, options[{label, note, images}]}]), the shape
// bin/crow-afk-page shows. Each decision of the latest summary is an inbox row of type choice
// (id afk:<date>:<project>:<n>). Answering or hiding one appends a line to
// decisions-<date>.md, the file the afk skill reads; that line keeps the row closed after a
// restart.

import (
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"crow-core/contract"
)

// AfkPrefix starts the inbox row id of an AFK decision.
const AfkPrefix = "afk:"

// afkHeading opens the answers core appends to decisions-<date>.md.
const afkHeading = "## Answers from Nest"

// AfkOption is one option of an AFK decision. Images are file paths, shown on the AFK
// return page, not in the inbox.
type AfkOption struct {
	Label  string   `json:"label"`
	Note   string   `json:"note,omitempty"`
	Images []string `json:"images,omitempty"`
}

// AfkDecision is one decision of an AFK summary with its row id and state.
type AfkDecision struct {
	ID        string      `json:"id"`
	Date      string      `json:"date"`
	Project   string      `json:"project"`
	Question  string      `json:"q"`
	Context   string      `json:"context,omitempty"`
	Recommend string      `json:"recommend,omitempty"`
	Options   []AfkOption `json:"options"`
	State     string      `json:"state"` // open, answered or hidden
	Created   string      `json:"created"`
	Answered  *string     `json:"answered"`
	Pick      string      `json:"pick,omitempty"`
}

// AfkAnswer is what answering an AFK decision returns.
type AfkAnswer struct {
	Decision AfkDecision `json:"decision"`
	File     string      `json:"file"`
	Line     string      `json:"line"`
}

type afkSummary struct {
	Projects json.RawMessage `json:"projects"`
}

type afkProject struct {
	Name      string `json:"name"`
	Decisions []struct {
		Q         string      `json:"q"`
		Context   string      `json:"context"`
		Recommend string      `json:"recommend"`
		Options   []AfkOption `json:"options"`
	} `json:"decisions"`
}

var (
	afkSummaryRe = regexp.MustCompile(`^summary-(\d{4}-\d{2}-\d{2})\.json$`)
	afkLineRe    = regexp.MustCompile(`^- (\S+) \[(afk:[^\]\s]+)\] (picked|hidden)(?: "((?:[^"\\]|\\.)*)")?`)
	afkSlugRe    = regexp.MustCompile(`[^a-z0-9.-]+`)
)

// afkSummaryPath is the latest summary-<date>.json of the AFK dir, or "" without one.
func (env Env) afkSummaryPath() (path, date string, err error) {
	if env.AfkDir == "" {
		return "", "", nil
	}
	ents, err := os.ReadDir(env.AfkDir)
	if errors.Is(err, os.ErrNotExist) {
		return "", "", nil
	}
	if err != nil {
		return "", "", err
	}
	for _, e := range ents {
		if m := afkSummaryRe.FindStringSubmatch(e.Name()); m != nil && !e.IsDir() && m[1] > date {
			date, path = m[1], filepath.Join(env.AfkDir, e.Name())
		}
	}
	return path, date, nil
}

func (env Env) afkDecisionsFile(date string) string {
	return filepath.Join(env.AfkDir, "decisions-"+date+".md")
}

// AfkStamp changes when the latest summary or its decisions file changes.
func (env Env) AfkStamp() (string, error) {
	p, date, err := env.afkSummaryPath()
	if err != nil || p == "" {
		return "", err
	}
	h := fnv.New64a()
	for _, f := range []string{p, env.afkDecisionsFile(date)} {
		if fi, err := os.Stat(f); err == nil {
			fmt.Fprintf(h, "%s:%d:%d;", f, fi.Size(), fi.ModTime().UnixNano())
		}
	}
	return strconv.FormatUint(h.Sum64(), 16), nil
}

// AfkDecisions reads the decisions of the latest AFK summary with their state.
func (env Env) AfkDecisions() ([]AfkDecision, error) {
	p, date, err := env.afkSummaryPath()
	if err != nil || p == "" {
		return nil, err
	}
	b, err := os.ReadFile(p)
	if err != nil {
		return nil, err
	}
	fi, err := os.Stat(p)
	if err != nil {
		return nil, err
	}
	var s afkSummary
	if err := json.Unmarshal(b, &s); err != nil {
		return nil, fmt.Errorf("afk summary %s: %w", filepath.Base(p), err)
	}
	projects, err := afkProjects(s.Projects)
	if err != nil {
		return nil, fmt.Errorf("afk summary %s: %w", filepath.Base(p), err)
	}
	done, err := env.afkDone(date)
	if err != nil {
		return nil, err
	}
	created := fi.ModTime().Format(time.RFC3339)
	out := []AfkDecision{}
	for _, pr := range projects {
		for i, d := range pr.Decisions {
			if strings.TrimSpace(d.Q) == "" {
				continue
			}
			ad := AfkDecision{ID: AfkPrefix + date + ":" + afkSlug(pr.Name) + ":" + strconv.Itoa(i+1), Date: date,
				Project: pr.Name, Question: d.Q, Context: d.Context, Recommend: d.Recommend,
				Options: d.Options, State: "open", Created: created}
			if ad.Options == nil {
				ad.Options = []AfkOption{}
			}
			if l, ok := done[ad.ID]; ok {
				ts := l.ts
				ad.State, ad.Answered, ad.Pick = l.state, &ts, l.pick
			}
			out = append(out, ad)
		}
	}
	return out, nil
}

// afkProjects reads projects as a list, or as an object keyed by project name.
func afkProjects(raw json.RawMessage) ([]afkProject, error) {
	var list []afkProject
	if len(raw) == 0 || string(raw) == "null" {
		return nil, nil
	}
	if err := json.Unmarshal(raw, &list); err == nil {
		return list, nil
	}
	var byName map[string]afkProject
	if err := json.Unmarshal(raw, &byName); err != nil {
		return nil, errors.New("projects: want a list or an object")
	}
	names := make([]string, 0, len(byName))
	for n := range byName {
		names = append(names, n)
	}
	slices.Sort(names)
	for _, n := range names {
		p := byName[n]
		if p.Name == "" {
			p.Name = n
		}
		list = append(list, p)
	}
	return list, nil
}

func afkSlug(name string) string {
	s := strings.Trim(afkSlugRe.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if s == "" {
		return "afk"
	}
	return s
}

type afkLine struct{ ts, state, pick string }

// afkDone reads the answer lines of decisions-<date>.md by row id.
func (env Env) afkDone(date string) (map[string]afkLine, error) {
	b, err := os.ReadFile(env.afkDecisionsFile(date))
	if errors.Is(err, os.ErrNotExist) {
		return map[string]afkLine{}, nil
	}
	if err != nil {
		return nil, err
	}
	out := map[string]afkLine{}
	for _, l := range strings.Split(string(b), "\n") {
		m := afkLineRe.FindStringSubmatch(strings.TrimSpace(l))
		if m == nil {
			continue
		}
		st := "answered"
		if m[3] == "hidden" {
			st = "hidden"
		}
		pick, _ := strconv.Unquote(`"` + m[4] + `"`)
		out[m[2]] = afkLine{ts: m[1], state: st, pick: pick}
	}
	return out, nil
}

// Row is the decision as an inbox row: type choice, so Nest reads it as a decision.
func (d AfkDecision) Row() contract.InboxItem {
	it := contract.InboxItem{ID: d.ID, Kind: "afk", Project: d.Project, Type: "choice", Source: "afk",
		File: "decisions-" + d.Date + ".md", Ask: strings.Join(strings.Fields(d.Question), " "),
		Verbs: []string{"pick"}, Blocking: true, Artifacts: []string{}, State: d.State,
		Created: d.Created, Answered: d.Answered}
	if r := []rune(it.Ask); len(r) > askMax {
		it.Ask = string(r[:askMax-1]) + "…"
	}
	return it
}

// InboxQuestion is the decision as an inbox question: option n has choice id "n".
func (d AfkDecision) InboxQuestion() contract.Question {
	q := contract.Question{ID: "q1", Text: d.Question, Blocking: true}
	cs := make([]contract.Choice, len(d.Options))
	for i, o := range d.Options {
		cs[i] = contract.Choice{ID: strconv.Itoa(i + 1), Label: o.Label}
		if o.Note != "" {
			note := o.Note
			cs[i].Note = &note
		}
	}
	q.Choices = &cs
	if n := d.recommended(); n > 0 {
		r := strconv.Itoa(n)
		q.Recommended = &r
	}
	return q
}

// recommended is the option number recommend names, as crow-afk-page matches it: the label
// starts with, or holds, the recommend text. 0 when none matches.
func (d AfkDecision) recommended() int {
	rec := strings.ToLower(strings.TrimSpace(d.Recommend))
	if rec == "" {
		return 0
	}
	for i, o := range d.Options {
		if strings.HasPrefix(strings.ToLower(o.Label), rec) {
			return i + 1
		}
	}
	for i, o := range d.Options {
		if strings.Contains(strings.ToLower(o.Label), rec) {
			return i + 1
		}
	}
	return 0
}

// FindAfk is the decision with row id id.
func (env Env) FindAfk(id string) (AfkDecision, error) {
	ds, err := env.AfkDecisions()
	if err != nil {
		return AfkDecision{}, err
	}
	for _, d := range ds {
		if d.ID == id {
			return d, nil
		}
	}
	return AfkDecision{}, failf(ErrNotFound, "no afk decision %q", id)
}

func (env Env) afkRows(all bool) ([]contract.InboxItem, error) {
	ds, err := env.AfkDecisions()
	if err != nil {
		return nil, err
	}
	out := []contract.InboxItem{}
	for _, d := range ds {
		if all || d.State == "open" {
			out = append(out, d.Row())
		}
	}
	return out, nil
}

// AnswerAfk records the pick of option (its number, 1 = first) and an optional note in
// decisions-<date>.md. A closed or unknown decision is refused.
func (env Env) AnswerAfk(id, option, note, surface string) (AfkAnswer, error) {
	if err := checkSurface(surface); err != nil {
		return AfkAnswer{}, err
	}
	d, err := env.openAfk(id)
	if err != nil {
		return AfkAnswer{Decision: d}, err
	}
	n, err := strconv.Atoi(strings.TrimSpace(option))
	if err != nil || n < 1 || n > len(d.Options) {
		return AfkAnswer{Decision: d}, failf(ErrInvalid, "%s: option %q, want 1..%d", d.ID, option, len(d.Options))
	}
	label := d.Options[n-1].Label
	line := fmt.Sprintf("- %s [%s] picked %s: %s", env.Now().Format(time.RFC3339), d.ID, strconv.Quote(label), oneLine(d.Question))
	if note = oneLine(note); note != "" {
		line += " Note: " + note
	}
	return env.afkWrite(d, line)
}

// HideAfk closes the decision without a pick.
func (env Env) HideAfk(id, surface string) (AfkAnswer, error) {
	if err := checkSurface(surface); err != nil {
		return AfkAnswer{}, err
	}
	d, err := env.openAfk(id)
	if err != nil {
		return AfkAnswer{Decision: d}, err
	}
	line := fmt.Sprintf("- %s [%s] hidden: %s", env.Now().Format(time.RFC3339), d.ID, oneLine(d.Question))
	return env.afkWrite(d, line)
}

func (env Env) openAfk(id string) (AfkDecision, error) {
	d, err := env.FindAfk(id)
	if err != nil {
		return d, err
	}
	if d.State != "open" {
		return d, failf(ErrConflict, "%s is %s", d.ID, d.State)
	}
	return d, nil
}

func (env Env) afkWrite(d AfkDecision, line string) (AfkAnswer, error) {
	p := env.afkDecisionsFile(d.Date)
	old, err := os.ReadFile(p)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return AfkAnswer{Decision: d}, err
	}
	var add strings.Builder
	if len(old) > 0 && old[len(old)-1] != '\n' {
		add.WriteString("\n")
	}
	if !strings.Contains(string(old), afkHeading) {
		if len(old) > 0 {
			add.WriteString("\n")
		}
		add.WriteString(afkHeading + "\n")
	}
	add.WriteString(line + "\n")
	f, err := os.OpenFile(p, os.O_WRONLY|os.O_APPEND|os.O_CREATE, 0o600)
	if err != nil {
		return AfkAnswer{Decision: d}, err
	}
	if _, err := f.WriteString(add.String()); err != nil {
		f.Close()
		return AfkAnswer{Decision: d}, err
	}
	if err := f.Close(); err != nil {
		return AfkAnswer{Decision: d}, err
	}
	nd, err := env.FindAfk(d.ID)
	return AfkAnswer{Decision: nd, File: p, Line: line}, err
}

func oneLine(s string) string { return strings.Join(strings.Fields(s), " ") }

// afkDetail fills `crow inbox show` for an AFK decision row.
func (env Env) afkDetail(d ItemDetail) (ItemDetail, error) {
	a, err := env.FindAfk(d.Item.ID)
	if err != nil {
		return d, err
	}
	d.Path = env.afkDecisionsFile(a.Date)
	d.Summary = a.Question
	if a.Context != "" {
		d.Summary += "\n\n" + a.Context
	}
	d.Questions = []contract.Question{a.InboxQuestion()}
	d.Answers = []string{}
	if a.Pick != "" {
		d.Answers = append(d.Answers, a.Pick)
	}
	return d, nil
}
