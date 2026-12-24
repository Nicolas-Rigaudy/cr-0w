package mission

// Asks from any session (req_077, item_348).
//
// A session runs `crow ask post`: core writes asks/<id>/ask.json and copies the attached
// files next to it. Each ask is an inbox row of kind ask (id ask/<id>) next to the mission
// rows, answered through the same InboxReply as a mission question. The answer is stored on
// the record, then delivered to the asking session through `cdx send` with no --from label,
// so the session reads it as the owner's words (crow_approval). A closed session keeps the
// answer on the record: `crow ask wait` returns it.

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"crow-core/contract"
)

// AskPrefix starts the inbox row id of an ask.
const AskPrefix = "ask/"

// AskOption is one choice of an ask.
type AskOption struct {
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
	Starts      bool   `json:"starts,omitempty"` // picking it starts a fresh run; only on an ask of an ended run (item_553)
}

// AskSession is the session that asked: the cdx account and launcher pid `cdx send` needs.
type AskSession struct {
	Account string `json:"account"`
	Pid     int    `json:"pid"`
	Cwd     string `json:"cwd,omitempty"`
}

// AskAnswer is the owner's answer: the words, and the options they name (1-based).
type AskAnswer struct {
	Text  string `json:"text"`
	Picks []int  `json:"picks"`
	// PickNotes holds the note of each pick, in the order of Picks ("" for none).
	PickNotes []string `json:"pick_notes,omitempty"`
	Other     string   `json:"other,omitempty"`
	Note      string   `json:"note,omitempty"`
	Surface   string   `json:"surface"`
	Hash      string   `json:"hash,omitempty"` // the approved or rejected text (item_175)
}

// AskPick is one picked option of a card answer (item_349): its 1-based number and note.
type AskPick struct {
	Option int    `json:"option"`
	Note   string `json:"note,omitempty"`
}

// AskCards is a card answer from Nest: the picks with their notes, the Other text and a
// general note.
type AskCards struct {
	Picks []AskPick `json:"picks"`
	Other string    `json:"other"`
	Note  string    `json:"note"`
}

// AskDelivery is what happened when core sent the answer to the asking session: sent, or
// kept on the record (no live session, or cdx send failed).
type AskDelivery struct {
	State string `json:"state"`
	Error string `json:"error,omitempty"`
	At    string `json:"at"`
}

// Ask is asks/<id>/ask.json.
type Ask struct {
	ID          string         `json:"id"`
	Title       string         `json:"title"`
	Summary     string         `json:"summary,omitempty"` // context the owner reads before the question (item_469)
	Question    string         `json:"question"`
	Options     []AskOption    `json:"options"`
	Recommend   int            `json:"recommend,omitempty"` // 1-based option, 0 for none
	Multi       bool           `json:"multi"`
	Other       bool           `json:"other"`
	Attachments []string       `json:"attachments"` // copies under the ask folder
	Project     string         `json:"project"`
	Child       string         `json:"child,omitempty"`  // registry id of the child the supervisor asks for (item_414)
	Prompt      string         `json:"prompt,omitempty"` // ref of the permission prompt a held session waits on (item_531)
	From        *AskFrom       `json:"from,omitempty"`   // the ended run whose question this is (item_553)
	Start       *AskStart      `json:"start,omitempty"`  // the fresh run its answer starts
	Record      *AskRecord     `json:"record,omitempty"` // the answer written on the linked item
	Session     AskSession     `json:"session"`
	State       string         `json:"state"` // open, answered, dropped
	Created     string         `json:"created"`
	Answered    *string        `json:"answered"`
	Answer      *AskAnswer     `json:"answer"`
	Delivery    *AskDelivery   `json:"delivery"`
	Approval    *Approval      `json:"approval,omitempty"`  // exact text to approve or reject (item_175)
	Compacted   *AskCompaction `json:"compacted,omitempty"` // the /compact a long wait sent (item_470)
}

// AskSpec is what `crow ask post` gives.
type AskSpec struct {
	Title       string
	Summary     string
	Question    string
	Options     []AskOption
	Recommend   int
	Multi       bool
	Other       bool
	Attachments []string // source paths, copied
	Project     string
	Child       string // the answer goes to this child's session
	Prompt      string // the permission prompt this ask is about: the phone gets one notice for both
	Session     AskSession
	From        *AskFrom // an ended run asks: the answer goes to its item or a fresh run, never to a session
}

// AskTitleMax is the longest ask title: it shows whole as the Inbox reader heading.
const AskTitleMax = 80

// CheckAskStandard holds an ask to the Inbox presentation standard (runbooks/ask-the-owner.md):
// a title the reader shows whole, a context summary, and for a choice one recommended option
// and a rationale on every option. A choice always offers "none of these": Other is set.
func CheckAskStandard(spec *AskSpec) error {
	if n := len([]rune(strings.TrimSpace(spec.Title))); n > AskTitleMax {
		return failf(ErrInvalid, "title is %d characters: keep it to %d, put the rest in --summary", n, AskTitleMax)
	}
	if strings.TrimSpace(spec.Summary) == "" {
		return failf(ErrInvalid, "an ask needs --summary: the context the owner reads before answering")
	}
	if len(spec.Options) == 0 {
		return nil
	}
	if spec.Recommend < 1 {
		return failf(ErrInvalid, "a choice needs --recommend N: the option you advise, its reason in that option's text")
	}
	for i, o := range spec.Options {
		if strings.TrimSpace(o.Description) == "" {
			return failf(ErrInvalid, "option %d %q has no rationale: write \"label::why it could be right\"", i+1, o.Label)
		}
	}
	spec.Other = true
	return nil
}

// Deliverer sends text to a live session as the owner's words.
type Deliverer func(s AskSession, text string) error

// CdxSend delivers through `cdx send <account> --pid <pid> --stdin`: no --from, so the
// session reads the owner's words. The text goes on stdin to stay out of argv.
func CdxSend(s AskSession, text string) error {
	ctx, cancel := context.WithTimeout(context.Background(), CdxSendTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "cdx", CdxSendArgs(s)...)
	cmd.Stdin = strings.NewReader(text)
	var out bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &out
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("cdx send: %v: %s", err, strings.TrimSpace(out.String()))
	}
	return nil
}

// CdxSendTimeout bounds one cdx send: a stuck send must not hold the caller.
var CdxSendTimeout = 15 * time.Second

// CdxSendArgs is the argv of CdxSend after cdx.
func CdxSendArgs(s AskSession) []string {
	return []string{"send", s.Account, "--pid", strconv.Itoa(s.Pid), "--stdin"}
}

func (env Env) asksDir() string {
	if env.AsksDir != "" {
		return env.AsksDir
	}
	return filepath.Join(filepath.Dir(env.Store.Root()), "asks")
}

func newAskID(now time.Time) string {
	b := make([]byte, 3)
	_, _ = rand.Read(b)
	return now.UTC().Format("20060102-150405") + "-" + hex.EncodeToString(b)
}

// PostAsk writes a new open ask and copies its attachments.
func (env Env) PostAsk(spec AskSpec) (Ask, error) {
	title := strings.TrimSpace(spec.Title)
	q := strings.TrimSpace(spec.Question)
	if title == "" || q == "" {
		return Ask{}, failf(ErrInvalid, "an ask needs a title and a question")
	}
	if spec.Recommend < 0 || spec.Recommend > len(spec.Options) {
		return Ask{}, failf(ErrInvalid, "recommend %d: want an option number from 1 to %d", spec.Recommend, len(spec.Options))
	}
	for i, o := range spec.Options {
		if strings.TrimSpace(o.Label) == "" {
			return Ask{}, failf(ErrInvalid, "option %d has no label", i+1)
		}
	}
	if spec.From != nil {
		old, found, err := env.askOfRun(*spec.From, q)
		if err != nil || found {
			return old, err
		}
		describeStarts(&spec)
	} else if slices.ContainsFunc(spec.Options, func(o AskOption) bool { return o.Starts }) {
		return Ask{}, failf(ErrInvalid, "only an ask of an ended run (--run) has options that start work")
	}
	now := env.Now()
	a := Ask{ID: newAskID(now), Title: title, Summary: strings.TrimSpace(spec.Summary), Question: q, Options: spec.Options, Recommend: spec.Recommend,
		Multi: spec.Multi, Other: spec.Other, Attachments: []string{}, Project: spec.Project,
		Child: strings.TrimSpace(spec.Child), Prompt: spec.Prompt, From: spec.From, Session: spec.Session, State: "open", Created: now.Format(time.RFC3339)}
	if a.Options == nil {
		a.Options = []AskOption{}
	}
	dir := filepath.Join(env.asksDir(), a.ID)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return Ask{}, err
	}
	for i, src := range spec.Attachments {
		dst := filepath.Join(dir, fmt.Sprintf("%02d-%s", i+1, filepath.Base(src)))
		if err := copyFile(src, dst); err != nil {
			_ = os.RemoveAll(dir)
			return Ask{}, failf(ErrInvalid, "attach %s: %v", src, err)
		}
		a.Attachments = append(a.Attachments, dst)
	}
	return a, env.writeAsk(a)
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

func (env Env) writeAsk(a Ask) error {
	b, err := json.MarshalIndent(a, "", "  ")
	if err != nil {
		return err
	}
	path := filepath.Join(env.asksDir(), a.ID, "ask.json")
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// ListAsks lists every ask, oldest first.
func (env Env) ListAsks() ([]Ask, error) {
	ents, err := os.ReadDir(env.asksDir())
	if errors.Is(err, os.ErrNotExist) {
		return []Ask{}, nil
	}
	if err != nil {
		return nil, err
	}
	out := []Ask{}
	for _, e := range ents {
		if !e.IsDir() {
			continue
		}
		a, err := env.readAsk(e.Name())
		if err != nil {
			continue // a half-written or foreign folder
		}
		out = append(out, a)
	}
	slices.SortStableFunc(out, func(x, y Ask) int {
		if c := strings.Compare(x.Created, y.Created); c != 0 {
			return c
		}
		return strings.Compare(x.ID, y.ID)
	})
	return out, nil
}

// AsksStamp changes whenever an ask file is written: it hashes the name, size and
// modification time of every asks/<id>/ask.json.
func (env Env) AsksStamp() (string, error) {
	ents, err := os.ReadDir(env.asksDir())
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	h := fnv.New64a()
	for _, e := range ents {
		if !e.IsDir() {
			continue
		}
		fi, err := os.Stat(filepath.Join(env.asksDir(), e.Name(), "ask.json"))
		if err != nil {
			continue
		}
		fmt.Fprintf(h, "%s:%d:%d;", e.Name(), fi.Size(), fi.ModTime().UnixNano())
	}
	return strconv.FormatUint(h.Sum64(), 16), nil
}

func (env Env) readAsk(id string) (Ask, error) {
	var a Ask
	if id == "" || filepath.Base(id) != id {
		return a, failf(ErrNotFound, "no ask %q", id)
	}
	b, err := os.ReadFile(filepath.Join(env.asksDir(), id, "ask.json"))
	if errors.Is(err, os.ErrNotExist) {
		return a, failf(ErrNotFound, "no ask %q", id)
	}
	if err != nil {
		return a, err
	}
	if err := json.Unmarshal(b, &a); err != nil {
		return a, fmt.Errorf("ask %s: %w", id, err)
	}
	return a, nil
}

// FindAsk finds an ask by id, unique id prefix, or its inbox row id.
func (env Env) FindAsk(ref string) (Ask, error) {
	ref = strings.TrimPrefix(strings.TrimPrefix(ref, AskPrefix), ApprovalPrefix)
	if run, ok := strings.CutPrefix(ref, RunRef); ok {
		return env.findRunAsk(run)
	}
	if a, err := env.readAsk(ref); err == nil {
		return a, nil
	}
	all, err := env.ListAsks()
	if err != nil {
		return Ask{}, err
	}
	var hits []Ask
	for _, a := range all {
		if ref != "" && strings.HasPrefix(a.ID, ref) {
			hits = append(hits, a)
		}
	}
	switch len(hits) {
	case 1:
		return hits[0], nil
	case 0:
		return Ask{}, failf(ErrNotFound, "no ask %q", ref)
	}
	return Ask{}, failf(ErrInvalid, "%q matches %d asks", ref, len(hits))
}

// Row is the inbox row of an ask.
func (a Ask) Row() contract.InboxItem {
	it := contract.InboxItem{ID: AskPrefix + a.ID, Kind: "ask", Project: a.Project, Type: "question",
		Source: "ask", File: "ask.json", Ask: a.Title + ": " + strings.Join(strings.Fields(a.Question), " "),
		Verbs: []string{"answer"}, Blocking: true, Artifacts: slices.Clone(a.Attachments), State: a.State,
		Created: a.Created, Answered: a.Answered}
	if a.Session.Account != "" && a.Session.Pid > 0 {
		it.Session = &contract.InboxSession{Account: a.Session.Account, Pid: a.Session.Pid}
	}
	if it.Artifacts == nil {
		it.Artifacts = []string{}
	}
	if a.Child != "" {
		it.Ask = "For child " + a.Child + ": " + it.Ask
	}
	if a.Approval != nil {
		it = a.approvalRow(it)
	}
	if r := []rune(it.Ask); len(r) > askMax {
		it.Ask = string(r[:askMax-1]) + "…"
	}
	return it
}

// InboxQuestion is the ask as an inbox question: option n has choice id "n", so the plain
// option list of the inbox answers it with the number.
func (a Ask) InboxQuestion() contract.Question {
	q := contract.Question{ID: "q1", Text: a.Question, Blocking: true}
	if len(a.Options) > 0 {
		cs := make([]contract.Choice, len(a.Options))
		for i, o := range a.Options {
			cs[i] = contract.Choice{ID: strconv.Itoa(i + 1), Label: o.Label}
			if o.Description != "" {
				note := o.Description
				cs[i].Note = &note
			}
		}
		q.Choices = &cs
	}
	if a.Recommend > 0 {
		r := strconv.Itoa(a.Recommend)
		q.Recommended = &r
	}
	return q
}

// askDetail fills `crow inbox show` for an ask row.
func (env Env) askDetail(d ItemDetail) (ItemDetail, error) {
	a, err := env.FindAsk(d.Item.ID)
	if err != nil {
		return d, err
	}
	d.Path = filepath.Join(env.asksDir(), a.ID, "ask.json")
	d.Summary = a.Title + ": " + a.Question
	if a.Approval != nil {
		d.Summary = a.Approval.Text
	}
	d.Questions = []contract.Question{a.InboxQuestion()}
	d.Answers = []string{}
	if a.Answer != nil {
		d.Answers = append(d.Answers, a.Answer.Text)
	}
	return d, nil
}

// askRows are the inbox rows of the asks.
func (env Env) askRows(all bool) ([]contract.InboxItem, error) {
	asks, err := env.ListAsks()
	if err != nil {
		return nil, err
	}
	out := []contract.InboxItem{}
	for _, a := range asks {
		if a.Approval != nil && a.State == "open" && a.Approval.expired(env.Now()) {
			a.State = "dropped" // its session is gone
		}
		if all || a.State == "open" {
			out = append(out, a.Row())
		}
	}
	return out, nil
}

// AnswerAsk stores the answer, closes the row and delivers the answer to the asking
// session. Words naming option numbers ("2", "1,3") pick those options.
func (env Env) AnswerAsk(ref string, words []string, surface string) (Ask, error) {
	if err := checkSurface(surface); err != nil {
		return Ask{}, err
	}
	a, err := env.FindAsk(ref)
	if err != nil {
		return a, err
	}
	if a.Approval != nil {
		return a, failf(ErrInvalid, "%s is an approval: answer it in Nest or with crow approve answer", a.ID)
	}
	if a.State != "open" {
		return a, failf(ErrConflict, "ask %s is %s", a.ID, a.State)
	}
	text := strings.Join(strings.Fields(strings.Join(words, " ")), " ")
	if text == "" {
		return a, failf(ErrInvalid, "ask %s: an answer needs words", a.ID)
	}
	ans := &AskAnswer{Text: text, Picks: []int{}, Surface: surface}
	if picks, ok := optionPicks(text, len(a.Options)); ok {
		if len(picks) > 1 && !a.Multi {
			return a, failf(ErrInvalid, "ask %s takes one option", a.ID)
		}
		labels := make([]string, len(picks))
		for i, p := range picks {
			labels[i] = a.Options[p-1].Label
		}
		ans.Picks, ans.Text = picks, strings.Join(labels, ", ")
	} else if len(a.Options) > 0 && !a.Other {
		if p := slices.IndexFunc(a.Options, func(o AskOption) bool { return strings.EqualFold(o.Label, text) }); p >= 0 {
			ans.Picks = []int{p + 1}
		} else {
			return a, failf(ErrInvalid, "ask %s: pick an option number (1 to %d)", a.ID, len(a.Options))
		}
	}
	ts := env.Now().Format(time.RFC3339)
	a.State, a.Answered, a.Answer = "answered", &ts, ans
	a.planStart()
	if err := env.writeAsk(a); err != nil {
		return a, err
	}
	return env.deliver(a)
}

// AnswerAskCards stores a card answer and delivers it. The session reads every pick with
// its note, the Other text and the general note as one line.
func (env Env) AnswerAskCards(ref string, c AskCards, surface string) (Ask, error) {
	if err := checkSurface(surface); err != nil {
		return Ask{}, err
	}
	a, err := env.FindAsk(ref)
	if err != nil {
		return a, err
	}
	if a.Approval != nil {
		return a, failf(ErrInvalid, "%s is an approval: answer it in Nest or with crow approve answer", a.ID)
	}
	if a.State != "open" {
		return a, failf(ErrConflict, "ask %s is %s", a.ID, a.State)
	}
	flat := func(s string) string { return strings.Join(strings.Fields(s), " ") }
	ans := &AskAnswer{Picks: []int{}, PickNotes: []string{}, Other: flat(c.Other), Note: flat(c.Note), Surface: surface}
	var parts []string
	for _, p := range c.Picks {
		if p.Option < 1 || p.Option > len(a.Options) {
			return a, failf(ErrInvalid, "ask %s: option %d: want 1 to %d", a.ID, p.Option, len(a.Options))
		}
		if slices.Contains(ans.Picks, p.Option) {
			return a, failf(ErrInvalid, "ask %s: option %d picked twice", a.ID, p.Option)
		}
		note := flat(p.Note)
		ans.Picks, ans.PickNotes = append(ans.Picks, p.Option), append(ans.PickNotes, note)
		part := a.Options[p.Option-1].Label
		if note != "" {
			part += " (note: " + note + ")"
		}
		parts = append(parts, part)
	}
	if ans.Other != "" {
		// Every choice offers "none of these" (item_469), asks posted before the standard too.
		if !a.Other && len(a.Options) == 0 {
			return a, failf(ErrInvalid, "ask %s takes no Other answer", a.ID)
		}
		parts = append(parts, "Other: "+ans.Other)
	}
	if len(parts) == 0 {
		return a, failf(ErrInvalid, "ask %s: pick an option or write Other", a.ID)
	}
	if len(parts) > 1 && !a.Multi {
		return a, failf(ErrInvalid, "ask %s takes one option", a.ID)
	}
	ans.Text = strings.Join(parts, "; ")
	if ans.Note != "" {
		ans.Text += ". Note: " + ans.Note
	}
	ts := env.Now().Format(time.RFC3339)
	a.State, a.Answered, a.Answer = "answered", &ts, ans
	a.planStart()
	if err := env.writeAsk(a); err != nil {
		return a, err
	}
	return env.deliver(a)
}

// optionPicks reads "2" or "1, 3" as option numbers within 1..n.
func optionPicks(text string, n int) ([]int, bool) {
	if n == 0 {
		return nil, false
	}
	var picks []int
	for _, f := range strings.FieldsFunc(text, func(r rune) bool { return r == ',' || r == ' ' }) {
		p, err := strconv.Atoi(f)
		if err != nil || p < 1 || p > n {
			return nil, false
		}
		if !slices.Contains(picks, p) {
			picks = append(picks, p)
		}
	}
	return picks, len(picks) > 0
}

// AnswerText is what the asking session receives. It never starts with "[": crow_approval
// reads a leading [label] as an agent message.
func (a Ask) AnswerText() string {
	if a.Answer == nil {
		return ""
	}
	return fmt.Sprintf("Answer to ask %s (%s): %s", a.ID, a.Title, a.Answer.Text)
}

// deliver sends the answer to the live asking session and records the outcome. A failed
// send keeps the answer on the record for `crow ask wait`; it is not an error.
func (env Env) deliver(a Ask) (Ask, error) {
	d := &AskDelivery{State: "kept", At: env.Now().Format(time.RFC3339)}
	switch {
	case a.From != nil:
		d.State = "recorded" // the run has ended: RecordAnswers and ClaimStarts take the answer on
	case a.Session.Account == "" || a.Session.Pid <= 0:
		d.Error = "no cdx session recorded"
	case env.Deliver == nil:
		d.Error = "no delivery configured"
	default:
		if err := env.Deliver(a.Session, a.AnswerText()); err != nil {
			d.Error = err.Error()
		} else {
			d.State = "sent"
		}
	}
	a.Delivery = d
	return a, env.writeAsk(a)
}

// CancelAsk drops an open ask. The asking session gets nothing; `crow ask wait` ends.
func (env Env) CancelAsk(ref, surface string) (Ask, error) {
	if err := checkSurface(surface); err != nil {
		return Ask{}, err
	}
	a, err := env.FindAsk(ref)
	if err != nil {
		return a, err
	}
	unlock, err := env.lockAsk(a.ID)
	if err != nil {
		return a, err
	}
	defer unlock()
	if a, err = env.readAsk(a.ID); err != nil {
		return a, err
	}
	if a.State != "open" {
		return a, failf(ErrConflict, "ask %s is %s", a.ID, a.State)
	}
	a.State = "dropped"
	return a, env.writeAsk(a)
}

// WaitAsk polls the ask until it is no longer open or timeout passes (0 waits forever).
func (env Env) WaitAsk(ref string, timeout, every time.Duration) (Ask, error) {
	a, err := env.FindAsk(ref)
	if err != nil {
		return a, err
	}
	end := time.Now().Add(timeout)
	// The answer is written before its delivery: wait for both, so the caller sees where it went.
	for a.State == "open" || (a.State == "answered" && a.Delivery == nil) {
		if timeout > 0 && !time.Now().Before(end) {
			if a.State != "open" {
				return a, nil
			}
			return a, failf(ErrConflict, "ask %s: no answer after %s", a.ID, timeout)
		}
		time.Sleep(every)
		if a, err = env.readAsk(a.ID); err != nil {
			return a, err
		}
	}
	return a, nil
}
