package mission

// The open question of an ended run (item_553).
//
// Nothing live can take the answer, so the ask stands alone: it names its run (From), and its
// answer only records, or starts one fresh run. Both go on the linked item. Core files the ask
// when the run ends; the supervisor may file it first with `crow ask post --run`. The fresh run
// reads the question, the answer, the item and the named files, never the old transcript.

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"crow-core/contract"
)

// RunRef names the ask of a run where an ask id goes: run:<run id>.
const RunRef = "run:"

// AskFrom is the ended run an ask comes from.
type AskFrom struct {
	Run    string   `json:"run"`
	Signal int      `json:"signal,omitempty"` // index of the question signal, 0 when the run sent none
	Label  string   `json:"label,omitempty"`
	Item   string   `json:"item,omitempty"`  // Logics ref the answer is written on
	Files  []string `json:"files,omitempty"` // drafts and reports the question names
}

// States of an AskStart.
const (
	StartPending = "pending"  // answered, no launch yet, or the last one was refused for now
	StartClaimed = "starting" // a launch runs
	StartDone    = "started"
	StartFailed  = "failed"
)

// AskStart is the fresh run an answer starts.
type AskStart struct {
	State  string `json:"state"`
	Label  string `json:"label"` // unique to the ask: the run ledger proves a launch by it
	Run    string `json:"run,omitempty"`
	Reason string `json:"reason,omitempty"` // why it failed, or what a pending one waits for
	Tries  int    `json:"tries,omitempty"`
	At     string `json:"at"`
}

// AskRecord is the write of the answer on the linked item.
type AskRecord struct {
	Done  bool   `json:"done"`
	Tries int    `json:"tries"`
	Error string `json:"error,omitempty"`
}

const (
	questionWindow = 48 * time.Hour   // a run that ended before this files no ask: no flood on a first start
	startGrace     = 10 * time.Minute // a claimed launch without a run after this failed: never started twice
	startWindow    = 24 * time.Hour   // a launch refused for now is tried again this long
	recordTries    = 5
)

// question is a question signal read into its parts.
type question struct {
	Text    string
	Options []AskOption
	Default int // option number, 0 for none
	Files   []string
}

// parseQuestion reads "text || record: label::why || start: label::why || default: 1 || file: /path",
// the line bin/crow-signal writes. A plain text is a question without options.
func parseQuestion(raw string) question {
	parts := strings.Split(raw, " || ")
	q := question{Text: strings.TrimSpace(parts[0])}
	for _, p := range parts[1:] {
		key, val, ok := strings.Cut(p, ":")
		val = strings.TrimSpace(val)
		label, why, _ := strings.Cut(val, "::")
		switch key = strings.TrimSpace(key); {
		case ok && val != "" && (key == "record" || key == "start"):
			q.Options = append(q.Options, AskOption{Label: strings.TrimSpace(label), Description: strings.TrimSpace(why), Starts: key == "start"})
		case ok && key == "default":
			q.Default, _ = strconv.Atoi(val)
		case ok && val != "" && key == "file":
			q.Files = append(q.Files, val)
		default: // not ours: the text holds the separator itself
			q.Text += " || " + strings.TrimSpace(p)
		}
	}
	if q.Default < 1 || q.Default > len(q.Options) {
		q.Default = 0
	}
	return q
}

var (
	defaultText = regexp.MustCompile(`(?i)\bdefault\s*:\s*(.+)$`)
	filePath    = regexp.MustCompile(`(?:/|\b[\w.-]+/)[\w./-]*\.[A-Za-z]{2,5}\b`)
)

// lastQuestion is the run's question: its last signal, when that one is a question.
func lastQuestion(ss []Signal, run string) (Signal, bool) {
	var last Signal
	for _, s := range ss {
		if s.RunID == run {
			last = s
		}
	}
	return last, last.Level == "question" && strings.TrimSpace(last.Text) != ""
}

// RunFrom is the origin of an ask filed by hand for a run, by id or unique id prefix. A run
// without a question signal is taken by its full id.
func (env Env) RunFrom(run, item string, files []string) (*AskFrom, error) {
	ss, err := env.Signals()
	if err != nil {
		return nil, err
	}
	var ids []string
	for _, s := range ss {
		if run != "" && strings.HasPrefix(s.RunID, run) && !slices.Contains(ids, s.RunID) {
			ids = append(ids, s.RunID)
		}
	}
	switch {
	case len(ids) > 1:
		return nil, failf(ErrInvalid, "%q matches %d runs", run, len(ids))
	case len(ids) == 0 && len(run) < 32:
		return nil, failf(ErrNotFound, "no run %q with a signal: give its full id", run)
	case len(ids) == 0:
		return &AskFrom{Run: run, Item: item, Files: files}, nil
	}
	f := &AskFrom{Run: ids[0], Item: item, Files: files}
	if s, ok := lastQuestion(ss, f.Run); ok {
		f.Signal, f.Label = s.Index, s.Label
		if f.Item == "" {
			f.Item = s.item()
		}
		if len(f.Files) == 0 {
			f.Files = questionFiles(parseQuestion(s.Text))
		}
	}
	return f, nil
}

// item is the Logics ref of the signal's run: its own link, else the one item its text names.
func (s Signal) item() string {
	if s.Item != "" {
		return s.Item
	}
	if ns := itemsOf(s.Text); len(ns) == 1 {
		return "item_" + ns[0]
	}
	return ""
}

func questionFiles(q question) []string {
	if len(q.Files) > 0 {
		return q.Files
	}
	return filePath.FindAllString(q.Text, -1)
}

// askOfRun finds the ask that already holds this question: the same signal of the same run,
// or for a run without one the same words.
func (env Env) askOfRun(f AskFrom, text string) (Ask, bool, error) {
	asks, err := env.ListAsks()
	if err != nil {
		return Ask{}, false, err
	}
	for _, a := range asks {
		if a.From != nil && a.From.Run == f.Run && a.From.Signal == f.Signal && (f.Signal > 0 || a.Question == text) {
			return a, true, nil
		}
	}
	return Ask{}, false, nil
}

// findRunAsk finds the last ask of a run, by run id.
func (env Env) findRunAsk(run string) (Ask, error) {
	asks, err := env.ListAsks()
	if err != nil {
		return Ask{}, err
	}
	for _, a := range slices.Backward(asks) {
		if a.From != nil && run != "" && a.From.Run == run {
			return a, nil
		}
	}
	return Ask{}, failf(ErrNotFound, "no ask of run %q", run)
}

// describeStarts says on every option whether it only records or starts work, before the pick.
func describeStarts(spec *AskSpec) {
	spec.Options = slices.Clone(spec.Options)
	for i, o := range spec.Options {
		head := "Only records."
		if o.Starts {
			head = "Starts a fresh run."
		}
		if !strings.HasPrefix(o.Description, head) {
			spec.Options[i].Description = strings.TrimSpace(head + " " + o.Description)
		}
	}
}

// FileRunQuestions posts one ask per ended run whose last signal is an open question. A hidden
// question, one an ask answered already, and one of a mission core runs (its report asks) file none.
func (env Env) FileRunQuestions() ([]Ask, error) {
	ss, err := env.Signals()
	if err != nil || len(ss) == 0 {
		return nil, err
	}
	ended, err := env.endedRuns()
	if err != nil {
		return nil, err
	}
	hidden, err := env.hiddenSignals()
	if err != nil {
		return nil, err
	}
	asks, err := env.ListAsks()
	if err != nil {
		return nil, err
	}
	var out []Ask
	var errs []error
	seen := map[string]bool{}
	for _, x := range ss {
		if seen[x.RunID] {
			continue
		}
		seen[x.RunID] = true
		at, ok := parseAt(ended[x.RunID])
		if !ok || env.Now().Sub(at) > questionWindow {
			continue
		}
		s, ok := lastQuestion(ss, x.RunID)
		if !ok || hidden[s.key()] || env.coreMission(s.Mission) || signalClosed(s, nil, asks) != "" ||
			slices.ContainsFunc(asks, func(a Ask) bool {
				return a.Child == s.RunID || a.From != nil && a.From.Run == s.RunID
			}) {
			continue
		}
		a, err := env.PostAsk(questionSpec(s))
		if err != nil {
			errs = append(errs, fmt.Errorf("run %s: %w", s.RunID, err))
			continue
		}
		out = append(out, a)
	}
	return out, errors.Join(errs...)
}

// coreMission says whether id is a mission core runs itself, not a group around a dispatch.
func (env Env) coreMission(id string) bool {
	if id == "" || env.Store == nil {
		return false
	}
	m, err := env.find(id)
	return err == nil && len(m.Runs) > 0
}

// questionSpec is the ask of a question signal.
func questionSpec(s Signal) AskSpec {
	q := parseQuestion(s.Text)
	files := questionFiles(q)
	label := s.Label
	if label == "" {
		label = s.RunID[:min(8, len(s.RunID))]
	}
	def := ""
	if m := defaultText.FindStringSubmatch(q.Text); m != nil {
		def = strings.TrimSpace(m[1])
	}
	if len(q.Options) == 0 {
		keep := "The run's own default stands."
		if def != "" {
			keep = "The default stands: " + def
		}
		q.Options = []AskOption{
			{Label: "Keep the default", Description: keep},
			{Label: "Go ahead", Description: "One new run reads the question, your note and the item. Say in the note what to do.", Starts: true},
		}
		q.Default = 1
	}
	if q.Default > 0 {
		def = q.Options[q.Default-1].Label
	}
	sum := "The run \"" + label + "\" ended with this question open."
	if def != "" {
		sum += " Default: " + strings.TrimRight(def, ".") + "."
	}
	if len(files) > 0 {
		sum += " Files: " + strings.Join(files, ", ") + "."
	}
	sum += " Without an answer the default stays and nothing starts. An answer in your own words is only recorded."
	return AskSpec{Title: questionTitle(q.Text), Summary: sum, Question: q.Text, Options: q.Options, Recommend: q.Default,
		Other: true, Project: s.Project, From: &AskFrom{Run: s.RunID, Signal: s.Index, Label: s.Label, Item: s.item(), Files: files}}
}

// questionTitle is the sentence that asks, else the start of the text, within AskTitleMax.
func questionTitle(text string) string {
	t := strings.Join(strings.Fields(text), " ")
	if i := strings.Index(t, "?"); i >= 0 {
		t = t[:i+1]
		if j := strings.LastIndex(t, ". "); j >= 0 {
			t = t[j+2:]
		}
	}
	if r := []rune(t); len(r) > AskTitleMax {
		t = strings.TrimSpace(string(r[:AskTitleMax-1])) + "…"
	}
	return t
}

var notSlug = regexp.MustCompile(`[^a-z0-9]+`)

// planStart marks the answered ask of an ended run for its fresh run when a picked option starts work.
func (a *Ask) planStart() {
	if a.From == nil || a.Answer == nil || !slices.ContainsFunc(a.Answer.Picks, func(p int) bool { return a.Options[p-1].Starts }) {
		return
	}
	slug := strings.Trim(notSlug.ReplaceAllString(strings.ToLower(a.Title), "-"), "-")
	if len(slug) > 40 {
		slug = strings.TrimRight(slug[:40], "-")
	}
	a.Start = &AskStart{State: StartPending, Label: "answer-" + slug + "-" + a.ID[strings.LastIndex(a.ID, "-")+1:], At: *a.Answered}
}

// StartPrompt is all the fresh run reads about the question.
func (a Ask) StartPrompt() string {
	var b strings.Builder
	fmt.Fprintf(&b, "Carry out the owner's answer to a question an earlier run left open. That run has ended: work from this text and the files below alone.\n\n")
	fmt.Fprintf(&b, "Question: %s\n", a.Question)
	for i, o := range a.Options {
		fmt.Fprintf(&b, "%d. %s\n", i+1, strings.TrimSpace(o.Label+". "+o.Description))
	}
	fmt.Fprintf(&b, "\nAnswer: %s\n", a.Answer.Text)
	if a.From.Item != "" {
		fmt.Fprintf(&b, "\nItem: %s (logics/backlog). Read it first.\n", a.From.Item)
	}
	if len(a.From.Files) > 0 {
		fmt.Fprintf(&b, "\nFiles: %s\n", strings.Join(a.From.Files, ", "))
	}
	// One sentence, so the dispatch gate reads it as a rule and not as an ask.
	b.WriteString("\nThe answer covers only what the question names, and it is no approval to mail, post, push to a work repo, open an MR or touch int or prod infra: do not do any of these, prepare them and say so in the report.\n")
	return b.String()
}

// StartJob is one launch to run outside the lock.
type StartJob struct {
	Ask    Ask
	Prompt string // file
}

func (env Env) claimFile(id string) string { return filepath.Join(env.asksDir(), id, "start.claim") }

// ClaimStarts claims every pending start. The claim file is made once per ask, whatever process
// answers it again. A claim left by a core that died settles on the run ledger, else fails.
func (env Env) ClaimStarts() ([]StartJob, error) {
	asks, err := env.ListAsks()
	if err != nil {
		return nil, err
	}
	var jobs []StartJob
	var errs []error
	for _, a := range asks {
		if a.Start == nil || a.Start.State != StartPending && a.Start.State != StartClaimed {
			continue
		}
		if run := env.launched(a.Start.Label); run != "" {
			errs = append(errs, env.setStart(a.ID, StartDone, run, "", false))
			continue
		}
		now := env.Now()
		f, err := os.OpenFile(env.claimFile(a.ID), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
		if errors.Is(err, os.ErrExist) {
			if fi, err := os.Stat(env.claimFile(a.ID)); err == nil && now.Sub(fi.ModTime()) > startGrace {
				errs = append(errs, env.setStart(a.ID, StartFailed, "", "core stopped during the launch and no run is on record", false))
			}
			continue
		}
		if err != nil {
			errs = append(errs, err)
			continue
		}
		f.Close()
		prompt := filepath.Join(env.asksDir(), a.ID, "start.md")
		a.Start.State, a.Start.Tries = StartClaimed, a.Start.Tries+1
		if err := errors.Join(os.WriteFile(prompt, []byte(a.StartPrompt()), 0o644), env.writeAsk(a)); err != nil {
			errs = append(errs, err, os.Remove(env.claimFile(a.ID)))
			continue
		}
		jobs = append(jobs, StartJob{Ask: a, Prompt: prompt})
	}
	return jobs, errors.Join(errs...)
}

// waits are the refusals that pass with time: nothing started, the next tick tries again.
var waits = []string{"no_room", "too_many_runs", "account_limit", "no_allowed_account", "cwd_busy"}

// SettleStart records how a claimed launch ended.
func (env Env) SettleStart(id string, st Started, launch error) error {
	if launch == nil {
		return env.setStart(id, StartDone, st.RunID, "", false)
	}
	a, err := env.readAsk(id)
	if err != nil {
		return err
	}
	var de *DispatchError
	if errors.As(launch, &de) && slices.Contains(waits, de.Code) {
		if at, ok := parseAt(a.Start.At); ok && env.Now().Sub(at) < startWindow {
			return env.setStart(id, StartPending, "", de.Message, true)
		}
	}
	if run := env.launched(a.Start.Label); run != "" { // it started, then its answer got lost
		return env.setStart(id, StartDone, run, "", false)
	}
	return env.setStart(id, StartFailed, "", launch.Error(), false)
}

// setStart writes the start state; free gives the claim back for a next try.
func (env Env) setStart(id, state, run, reason string, free bool) error {
	a, err := env.readAsk(id)
	if err != nil {
		return err
	}
	a.Start.State, a.Start.Run, a.Start.Reason = state, run, strings.Join(strings.Fields(reason), " ")
	if err := env.writeAsk(a); err != nil {
		return err
	}
	if free {
		return os.Remove(env.claimFile(id))
	}
	return nil
}

// launched is the run id of the ledger row with this label, empty when none has it.
func (env Env) launched(label string) string {
	f, err := os.Open(filepath.Join(env.SignalsDir, "runs.jsonl"))
	if err != nil {
		return ""
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Buffer(nil, 4<<20)
	for sc.Scan() {
		var r struct {
			RunID string `json:"run_id"`
			Label string `json:"label"`
		}
		if json.Unmarshal(sc.Bytes(), &r) == nil && r.Label == label {
			return r.RunID
		}
	}
	return ""
}

// ErrLater is a record that cannot be written now: the next tick tries again, no try is counted.
var ErrLater = errors.New("the answer is written on its item later")

// RecordAnswers writes each answer of an ended run's ask on its linked item, through record.
func (env Env) RecordAnswers(record func(a Ask) error) error {
	asks, err := env.ListAsks()
	if err != nil {
		return err
	}
	var errs []error
	for _, a := range asks {
		if a.From == nil || a.From.Item == "" || a.State != "answered" || a.Record != nil && (a.Record.Done || a.Record.Tries >= recordTries) {
			continue
		}
		rerr := record(a)
		if errors.Is(rerr, ErrLater) {
			errs = append(errs, fmt.Errorf("ask %s on %s: %w", a.ID, a.From.Item, rerr))
			continue
		}
		if a, err = env.readAsk(a.ID); err != nil { // a start may have settled meanwhile
			errs = append(errs, err)
			continue
		}
		r := AskRecord{Done: rerr == nil, Tries: 1}
		if a.Record != nil {
			r.Tries += a.Record.Tries
		}
		if rerr != nil {
			r.Error = rerr.Error()
			errs = append(errs, fmt.Errorf("ask %s on %s: %w", a.ID, a.From.Item, rerr))
		}
		a.Record = &r
		errs = append(errs, env.writeAsk(a))
	}
	return errors.Join(errs...)
}

// RunQuestions are the asks of ended runs Desk shows on the run's row, by run id: the open ones,
// and an answered one whose fresh run could not start.
func (env Env) RunQuestions() (map[string]contract.WorkAsk, error) {
	asks, err := env.ListAsks()
	if err != nil {
		return nil, err
	}
	out := map[string]contract.WorkAsk{}
	for _, a := range asks {
		if a.From == nil {
			continue
		}
		w := contract.WorkAsk{ID: AskPrefix + a.ID, Title: a.Title, State: "open", Since: a.Created}
		if a.Start != nil && a.Start.State == StartFailed {
			w.State, w.Reason, w.Since = "failed", a.Start.Reason, a.Start.At
		} else if a.State != "open" {
			continue
		}
		out[a.From.Run] = w
	}
	return out, nil
}
