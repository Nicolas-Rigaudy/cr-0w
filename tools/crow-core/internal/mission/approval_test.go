package mission

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func noLog(Ask) error { return nil }

func postText(t *testing.T, env Env, text string) (Ask, string) {
	t.Helper()
	f := filepath.Join(t.TempDir(), "mail.txt")
	if err := os.WriteFile(f, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
	a, err := env.PostApproval(ApprovalSpec{Approval: Approval{Action: "mail", Target: "a@example.com", File: f}, Project: "demo", Timeout: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	return a, f
}

func TestApprovalRowCarriesTheWholeText(t *testing.T) {
	env, _ := askEnv(t, nil)
	text := "Subject: hello\n\n" + strings.Repeat("A long line of the draft.\n", 400) + "The end."
	a, _ := postText(t, env, text)
	items, err := env.Inbox(false)
	if err != nil {
		t.Fatal(err)
	}
	for _, it := range items {
		if it.ID != ApprovalPrefix+a.ID {
			continue
		}
		if it.Source != "approval" || it.Approval == nil || it.Approval.Text != text || it.Approval.Hash != a.Approval.Hash {
			t.Fatalf("row = %+v", it)
		}
		return
	}
	t.Fatal("the approval is not in the inbox")
}

func TestApprovalOfAChangedTextIsAConflict(t *testing.T) {
	env, _ := askEnv(t, nil)
	a, f := postText(t, env, "first")
	if err := os.WriteFile(f, []byte("second"), 0o600); err != nil {
		t.Fatal(err)
	}
	got, err := env.AnswerApproval(a.ID, "approve", a.Approval.Hash, "", "nest", noLog)
	if !errors.Is(err, ErrConflict) || got.State != "open" {
		t.Fatalf("state %s, err %v", got.State, err)
	}
	now, err := env.FindAsk(a.ID)
	if err != nil || now.State != "open" || now.Approval.Text != "second" {
		t.Fatalf("the row must show the new text: %+v %v", now.Approval, err)
	}
	// The new hash is approved, then the text changes before the action.
	ok, err := env.AnswerApproval(a.ID, "approve", now.Approval.Hash, "", "nest", noLog)
	if err != nil || env.CheckApproved(ok) != nil {
		t.Fatalf("approve: %v", err)
	}
	if err := os.WriteFile(f, []byte("third"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := env.CheckApproved(ok); !errors.Is(err, ErrConflict) {
		t.Fatalf("a text changed after the approval must not run: %v", err)
	}
}

func TestApprovalFirstAnswerWinsAndIsLoggedFirst(t *testing.T) {
	env, _ := askEnv(t, nil)
	a, _ := postText(t, env, "text")
	bad := errors.New("disk full")
	if _, err := env.AnswerApproval(a.ID, "approve", a.Approval.Hash, "", "nest", func(Ask) error { return bad }); !errors.Is(err, bad) {
		t.Fatalf("err = %v", err)
	}
	if now, _ := env.FindAsk(a.ID); now.State != "open" {
		t.Fatal("an answer without its event must not count")
	}
	r, err := env.AnswerApproval(a.ID, "reject", a.Approval.Hash, " too long ", "nest", noLog)
	if err != nil || r.Answer.Hash != a.Approval.Hash {
		t.Fatalf("%+v %v", r.Answer, err)
	}
	if err := env.CheckApproved(r); err == nil || !strings.Contains(err.Error(), "too long") {
		t.Fatalf("the reject must carry its note: %v", err)
	}
	if _, err := env.AnswerApproval(a.ID, "approve", a.Approval.Hash, "", "cli", noLog); !errors.Is(err, ErrConflict) {
		t.Fatalf("second answer: %v", err)
	}
}

func TestGenericAnswersCannotApprove(t *testing.T) {
	env, _ := askEnv(t, nil)
	a, _ := postText(t, env, "text")
	if _, err := env.AnswerAsk(a.ID, []string{"approve"}, "nest"); err == nil {
		t.Error("AnswerAsk answered an approval")
	}
	if _, err := env.AnswerAskCards(a.ID, AskCards{Other: "approve"}, "nest"); err == nil {
		t.Error("AnswerAskCards answered an approval")
	}
	if now, _ := env.FindAsk(a.ID); now.State != "open" {
		t.Errorf("state = %s", now.State)
	}
}

func TestApprovalExpiresWithItsSession(t *testing.T) {
	env, _ := askEnv(t, nil)
	a, _ := postText(t, env, "text")
	late := env
	at := env.Now().Add(2 * time.Hour)
	late.Now = func() time.Time { return at }
	if _, err := late.AnswerApproval(a.ID, "approve", a.Approval.Hash, "", "nest", noLog); !errors.Is(err, ErrConflict) {
		t.Fatalf("expired: %v", err)
	}
	b, _ := postText(t, env, "text")
	ctx, stop := context.WithCancel(context.Background())
	stop()
	if got, err := env.WaitApproval(ctx, b.ID, time.Millisecond); err == nil || got.State != "dropped" {
		t.Fatalf("a cancelled wait drops the row: %s %v", got.State, err)
	}
}

func TestApprovalRefusesTextTheOwnerCannotSee(t *testing.T) {
	for name, text := range map[string]string{"empty": " \n", "bidi": "pay \u202e001", "escape": "a\x1b[2Kb", "long": strings.Repeat("x", approvalMax+1), "utf8": "\xff"} {
		if checkText(text) == nil {
			t.Errorf("%s: want a refusal", name)
		}
	}
}

func git(t *testing.T, dir string, args ...string) string {
	t.Helper()
	cmd := exec.Command("git", append([]string{"-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"}, args...)...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
	return strings.TrimSpace(string(out))
}

func TestPushTextFollowsTheBranch(t *testing.T) {
	dir := t.TempDir()
	bare, repo := filepath.Join(dir, "remote.git"), filepath.Join(dir, "repo")
	git(t, dir, "init", "-q", "--bare", bare)
	git(t, dir, "init", "-q", "-b", "topic", repo)
	git(t, repo, "remote", "add", "origin", bare)
	git(t, repo, "commit", "-q", "--allow-empty", "-m", "one")
	p := PushSource{Repo: repo, Remote: "origin", Branch: "topic"}

	text, err := p.read()
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"Branch  topic", "Remote  origin  " + bare, "New branch", "Commits (1)", " one"} {
		if !strings.Contains(text, want) {
			t.Errorf("no %q in\n%s", want, text)
		}
	}
	if got := strings.Join(p.command(), " "); got != "git push origin "+p.Head+":refs/heads/topic" {
		t.Errorf("command = %s", got)
	}

	git(t, repo, "push", "-q", "origin", "topic")
	if _, err := p.read(); err == nil || !strings.Contains(err.Error(), "nothing to push") {
		t.Errorf("err = %v", err)
	}
	git(t, repo, "commit", "-q", "--amend", "--allow-empty", "-m", "uno")
	if _, err := p.read(); err == nil {
		t.Error("a diverged branch needs --force-with-lease")
	}
	p.Force = true
	if text, err = p.read(); err != nil || !strings.Contains(text, "Commits removed from the remote (1)") {
		t.Errorf("%v\n%s", err, text)
	}
	if got := strings.Join(p.command(), " "); !strings.Contains(got, "--force-with-lease=refs/heads/topic:"+p.Base) {
		t.Errorf("command = %s", got)
	}
}
