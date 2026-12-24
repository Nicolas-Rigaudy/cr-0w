package mission

// Work approvals on the exact text (item_175).
//
// A session that needs the owner's OK for a push, an MR, a mail or a Teams post files an
// approval: an ask record that carries the action, the target and the full text. It is an
// inbox row of kind approval (id approval/<id>), in the same store as the asks (adr_001).
// The answer names the hash of the text the owner saw. The text is read again from its
// source at the answer and just before the action: another hash refuses both.

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"syscall"
	"time"
	"unicode"
	"unicode/utf8"

	"crow-core/contract"
)

// ApprovalPrefix starts the inbox row id of an approval.
const ApprovalPrefix = "approval/"

// approvalMax bounds the text in bytes: the whole text travels with its inbox row.
const approvalMax = 64 << 10

// TextArg is the command argument replaced by the approved text.
const TextArg = "@text"

// ApprovalActions are the actions that need the owner's OK. Merge is not one: it never runs on work.
var ApprovalActions = []string{"push", "mr", "mail", "teams"}

// PushSource is the push an approval is about; its text is built from the repository.
type PushSource struct {
	Repo   string `json:"repo"`
	Remote string `json:"remote"`
	Branch string `json:"branch"`
	Force  bool   `json:"force,omitempty"` // --force-with-lease on the remote head shown
	Head   string `json:"head"`
	Base   string `json:"base,omitempty"` // remote head when the text was built, empty for a new branch
}

// Approval is the part of an ask record that waits for Approve or Reject.
type Approval struct {
	Action  string      `json:"action"`
	Target  string      `json:"target"`
	Text    string      `json:"text"`
	DiffRef string      `json:"diff_ref,omitempty"`
	Command []string    `json:"command,omitempty"` // what runs on Approve, TextArg stands for the text
	Cwd     string      `json:"cwd,omitempty"`     // where Command runs
	Hash    string      `json:"hash"`
	File    string      `json:"file,omitempty"` // source of the text
	Push    *PushSource `json:"push,omitempty"`
	Until   string      `json:"until"` // nobody waits after this time
}

func (p Approval) sum() string {
	b, _ := json.Marshal([]any{p.Action, p.Target, p.Text, p.DiffRef, p.Command, p.Cwd})
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

// expired is true once the requesting session stopped waiting.
func (p Approval) expired(now time.Time) bool {
	t, err := time.Parse(time.RFC3339, p.Until)
	return err != nil || !now.Before(t)
}

// checkText refuses a text the owner cannot see whole: empty, too long, or with hidden characters.
func checkText(s string) error {
	if strings.TrimSpace(s) == "" {
		return failf(ErrInvalid, "an approval needs a text")
	}
	if len(s) > approvalMax {
		return failf(ErrInvalid, "the text is %d bytes: the limit is %d", len(s), approvalMax)
	}
	if !utf8.ValidString(s) {
		return failf(ErrInvalid, "the text is not UTF-8")
	}
	for _, r := range s {
		if (unicode.IsControl(r) && r != '\n' && r != '\t' && r != '\r') || (r >= 0x202A && r <= 0x202E) || (r >= 0x2066 && r <= 0x2069) {
			return failf(ErrInvalid, "the text has a hidden character (%U)", r)
		}
	}
	return nil
}

// build reads the text from its source and sets the hash.
func (p Approval) build() (Approval, error) {
	switch {
	case p.Push != nil:
		src := *p.Push
		text, err := src.read()
		if err != nil {
			return p, err
		}
		p.Push, p.Text = &src, text
		p.DiffRef = src.Head
		if src.Base != "" {
			p.DiffRef = src.Base + ".." + src.Head
		}
		p.Command, p.Cwd = src.command(), src.Repo
	case p.File != "":
		b, err := os.ReadFile(p.File)
		if err != nil {
			return p, failf(ErrInvalid, "text file: %v", err)
		}
		p.Text = string(b)
	}
	if err := checkText(p.Text); err != nil {
		return p, err
	}
	if err := checkText(strings.Join(append([]string{p.Target}, p.Command...), " ")); err != nil {
		return p, fmt.Errorf("target or command: %w", err)
	}
	p.Hash = p.sum()
	return p, nil
}

func gitOut(repo string, args ...string) (string, error) {
	cmd := exec.Command("git", append([]string{"-C", repo}, args...)...)
	var errb strings.Builder
	cmd.Stderr = &errb
	out, err := cmd.Output()
	if err != nil {
		return "", failf(ErrInvalid, "git %s: %s", args[0], strings.TrimSpace(errb.String()+" "+err.Error()))
	}
	return strings.TrimSpace(string(out)), nil
}

var urlUser = regexp.MustCompile(`^(https?://)[^/@]*@`)

// read fills Head and Base and returns the push as the owner reads it: branch, remote, commits.
func (p *PushSource) read() (string, error) {
	url, err := gitOut(p.Repo, "remote", "get-url", "--push", p.Remote)
	if err != nil {
		return "", err
	}
	if p.Head, err = gitOut(p.Repo, "rev-parse", "--verify", "refs/heads/"+p.Branch+"^{commit}"); err != nil {
		return "", err
	}
	p.Base, _ = gitOut(p.Repo, "rev-parse", "--verify", "-q", "refs/remotes/"+p.Remote+"/"+p.Branch)
	rng := []string{p.Head, "--not", "--remotes=" + p.Remote}
	if p.Base != "" {
		rng = []string{p.Base + ".." + p.Head}
	}
	log, err := gitOut(p.Repo, append([]string{"log", "--no-color", "--no-decorate", "--no-show-signature", "--format=%h %s"}, rng...)...)
	if err != nil {
		return "", err
	}
	var commits []string
	if log != "" {
		commits = strings.Split(log, "\n")
	}
	dropped := ""
	if p.Base != "" {
		if dropped, err = gitOut(p.Repo, "log", "--no-color", "--no-decorate", "--no-show-signature", "--format=%h %s", p.Head+".."+p.Base); err != nil {
			return "", err
		}
	}
	if dropped != "" && !p.Force {
		return "", failf(ErrInvalid, "%s/%s has commits that %s does not: rebase, or ask with --force-with-lease", p.Remote, p.Branch, p.Branch)
	}
	if len(commits) == 0 && dropped == "" && p.Base != "" {
		return "", failf(ErrInvalid, "nothing to push: %s/%s is at %s", p.Remote, p.Branch, p.Head[:12])
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Branch  %s\nRemote  %s  %s\nRepo    %s\nHead    %s\n", p.Branch, p.Remote, urlUser.ReplaceAllString(url, "$1"), p.Repo, p.Head)
	if p.Base == "" {
		b.WriteString("New branch on the remote\n")
	} else {
		fmt.Fprintf(&b, "Remote head  %s\n", p.Base)
	}
	if p.Force {
		b.WriteString("Force push with lease\n")
	}
	fmt.Fprintf(&b, "\nCommits (%d)\n%s\n", len(commits), strings.Join(commits, "\n"))
	if dropped != "" {
		fmt.Fprintf(&b, "\nCommits removed from the remote (%d)\n%s\n", strings.Count(dropped, "\n")+1, dropped)
	}
	return b.String(), nil
}

// command pushes the exact commit shown, never the branch name: a later commit stays local.
func (p PushSource) command() []string {
	argv := []string{"git", "push"}
	if p.Force {
		argv = append(argv, "--force-with-lease=refs/heads/"+p.Branch+":"+p.Base)
	}
	return append(argv, p.Remote, p.Head+":refs/heads/"+p.Branch)
}

// ApprovalSpec is what `crow approve` gives.
type ApprovalSpec struct {
	Approval
	Project string
	Session AskSession
	Timeout time.Duration
}

// PostApproval writes an open approval with its text read from the source.
func (env Env) PostApproval(spec ApprovalSpec) (Ask, error) {
	p := spec.Approval
	p.Target = strings.TrimSpace(p.Target)
	if !slices.Contains(ApprovalActions, p.Action) {
		return Ask{}, failf(ErrInvalid, "action %q: want one of %s", p.Action, strings.Join(ApprovalActions, ", "))
	}
	if p.Target == "" {
		return Ask{}, failf(ErrInvalid, "an approval needs a target")
	}
	if spec.Timeout <= 0 {
		return Ask{}, failf(ErrInvalid, "an approval needs a time limit")
	}
	p, err := p.build()
	if err != nil {
		return Ask{}, err
	}
	now := env.Now()
	p.Until = now.Add(spec.Timeout).Format(time.RFC3339)
	a := Ask{ID: newAskID(now), Title: approvalTitle(p), Question: "Approve this exact text?", Options: []AskOption{}, Attachments: []string{},
		Project: spec.Project, Session: spec.Session, State: "open", Created: now.Format(time.RFC3339), Approval: &p}
	if err := os.MkdirAll(filepath.Join(env.asksDir(), a.ID), 0o755); err != nil {
		return Ask{}, err
	}
	return a, env.writeAsk(a)
}

func approvalTitle(p Approval) string {
	word := map[string]string{"push": "Push", "mr": "Open MR", "mail": "Send mail", "teams": "Post on Teams"}[p.Action]
	return word + ": " + strings.Join(strings.Fields(p.Target), " ")
}

// lockAsk serialises the writers of one ask across processes: the first answer wins.
func (env Env) lockAsk(id string) (func(), error) {
	f, err := os.OpenFile(filepath.Join(env.asksDir(), id, ".lock"), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX); err != nil {
		f.Close()
		return nil, err
	}
	return func() { f.Close() }, nil // closing releases the lock
}

// findApproval finds an approval by id, id prefix or row id.
func (env Env) findApproval(ref string) (Ask, error) {
	a, err := env.FindAsk(strings.TrimPrefix(ref, ApprovalPrefix))
	if err == nil && a.Approval == nil {
		err = failf(ErrNotFound, "%s is not an approval", ref)
	}
	return a, err
}

// refreshApproval reads the text again and stores a changed one. The caller holds the lock.
func (env Env) refreshApproval(a Ask) (Ask, bool, error) {
	p, err := a.Approval.build()
	if err != nil || p.Hash == a.Approval.Hash {
		return a, false, err
	}
	a.Approval = &p
	return a, true, env.writeAsk(a)
}

// AnswerApproval records Approve or Reject for the text with this hash. Another text is a
// conflict and nothing is recorded. record logs the answer first: no event, no answer.
func (env Env) AnswerApproval(ref, verb, hash, note, surface string, record func(Ask) error) (Ask, error) {
	if err := checkSurface(surface); err != nil {
		return Ask{}, err
	}
	if verb != "approve" && verb != "reject" {
		return Ask{}, failf(ErrInvalid, "verb %q: want approve or reject", verb)
	}
	a, err := env.findApproval(ref)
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
		return a, failf(ErrConflict, "approval %s is %s", a.ID, a.State)
	}
	if a.Approval.expired(env.Now()) {
		return a, failf(ErrConflict, "approval %s expired: the session stopped waiting", a.ID)
	}
	if verb == "approve" {
		var changed bool
		if a, changed, err = env.refreshApproval(a); err != nil {
			return a, failf(ErrConflict, "the text cannot be read again: %v", err)
		}
		if changed || hash != a.Approval.Hash {
			return a, failf(ErrConflict, "the text changed after it was shown: read it again")
		}
	} else if hash != a.Approval.Hash {
		return a, failf(ErrConflict, "the text changed after it was shown: read it again")
	}
	ts := env.Now().Format(time.RFC3339)
	a.State, a.Answered = "answered", &ts
	a.Answer = &AskAnswer{Text: verb, Picks: []int{}, Note: strings.TrimSpace(note), Surface: surface, Hash: hash}
	// The requesting command waits on the record: nothing is sent to its session.
	a.Delivery = &AskDelivery{State: "recorded", At: ts}
	if err := record(a); err != nil {
		return a, fmt.Errorf("answer not recorded, action log: %w", err)
	}
	return a, env.writeAsk(a)
}

// WaitApproval waits for the answer and keeps the shown text current. On the time limit or a
// cancelled ctx the row is dropped: an approval nobody waits for cannot be given.
func (env Env) WaitApproval(ctx context.Context, id string, every time.Duration) (Ask, error) {
	for {
		a, err := env.pollApproval(id, ctx.Err() != nil)
		if err != nil || a.State != "open" {
			return a, err
		}
		select {
		case <-ctx.Done():
		case <-time.After(every):
		}
	}
}

func (env Env) pollApproval(id string, stop bool) (Ask, error) {
	unlock, err := env.lockAsk(id)
	if err != nil {
		return Ask{}, err
	}
	defer unlock()
	a, err := env.readAsk(id)
	if err != nil || a.State != "open" {
		return a, err
	}
	if stop || a.Approval.expired(env.Now()) {
		a.State = "dropped"
		return a, errors.Join(env.writeAsk(a), failf(ErrConflict, "approval %s: no answer, request withdrawn", a.ID))
	}
	b, _, err := env.refreshApproval(a)
	if err != nil { // the source is gone or no longer valid: there is no text to approve
		a.State = "dropped"
		return a, errors.Join(env.writeAsk(a), err)
	}
	return b, nil
}

// CheckApproved is the last check before the action: approved, and the text is still the one shown.
func (env Env) CheckApproved(a Ask) error {
	if a.Approval == nil || a.State != "answered" || a.Answer == nil {
		return failf(ErrConflict, "approval %s is %s", a.ID, a.State)
	}
	if a.Answer.Text != "approve" {
		if a.Answer.Note != "" {
			return failf(ErrConflict, "rejected: %s", a.Answer.Note)
		}
		return failf(ErrConflict, "rejected")
	}
	p, err := a.Approval.build()
	if err != nil {
		return err
	}
	if p.Hash != a.Answer.Hash {
		return failf(ErrConflict, "the text changed after the approval: nothing ran")
	}
	return nil
}

// Argv is the approved command with the text in place of TextArg.
func (p Approval) Argv() []string {
	argv := slices.Clone(p.Command)
	for i := range argv {
		if argv[i] == TextArg {
			argv[i] = p.Text
		}
	}
	return argv
}

// approvalRow turns the ask row of an approval into its own kind.
func (a Ask) approvalRow(it contract.InboxItem) contract.InboxItem {
	p := a.Approval
	it.ID, it.Kind, it.Type, it.Source = ApprovalPrefix+a.ID, "approval", "approval", "approval"
	it.Verbs = []string{"approve", "reject"}
	it.Ask = a.Title
	it.Approval = &contract.InboxApproval{Action: p.Action, Target: p.Target, Text: p.Text, Hash: p.Hash, DiffRef: p.DiffRef,
		Command: strings.Join(quoteArgs(p.Command), " "), Cwd: p.Cwd, Until: p.Until}
	return it
}

var plainArg = regexp.MustCompile(`^[\w@%+=:,./-]+$`)

func quoteArgs(argv []string) []string {
	out := make([]string, len(argv))
	for i, s := range argv {
		if out[i] = s; !plainArg.MatchString(s) {
			out[i] = "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
		}
	}
	return out
}
