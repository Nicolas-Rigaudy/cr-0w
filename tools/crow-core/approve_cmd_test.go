package main

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crow-core/contract"
	"crow-core/internal/api"
	"crow-core/internal/mission"
)

func approveEnv(t *testing.T) (mission.Env, approveDeps) {
	t.Helper()
	dir := t.TempDir()
	return mission.Env{AsksDir: filepath.Join(dir, "asks"), Now: time.Now},
		approveDeps{getenv: func(string) string { return "" }, stdin: strings.NewReader(""), log: filepath.Join(dir, api.ActionLogName), every: 5 * time.Millisecond}
}

func gitT(t *testing.T, dir string, args ...string) string {
	t.Helper()
	out, err := exec.Command("git", append([]string{"-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"}, args...)...).CombinedOutput()
	if err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
	return strings.TrimSpace(string(out))
}

// openRow waits for the one open approval of env.
func openRow(t *testing.T, env mission.Env) contract.InboxItem {
	t.Helper()
	for end := time.Now().Add(10 * time.Second); time.Now().Before(end); time.Sleep(5 * time.Millisecond) {
		dirs, _ := os.ReadDir(env.AsksDir)
		for _, d := range dirs {
			if a, err := env.FindAsk(d.Name()); err == nil && a.State == "open" {
				return a.Row()
			}
		}
	}
	t.Fatal("no open approval")
	return contract.InboxItem{}
}

// A session asks to push a branch to a local bare remote; the owner answers on the row (AC1).
func TestApprovePushRunsOnlyWhenApproved(t *testing.T) {
	for _, verb := range []string{"approve", "reject"} {
		t.Run(verb, func(t *testing.T) {
			dir := t.TempDir()
			bare, repo := filepath.Join(dir, "remote.git"), filepath.Join(dir, "repo")
			gitT(t, dir, "init", "-q", "--bare", bare)
			gitT(t, dir, "init", "-q", "-b", "topic", repo)
			gitT(t, repo, "remote", "add", "origin", bare)
			gitT(t, repo, "commit", "-q", "--allow-empty", "-m", "add the lamp")
			head := gitT(t, repo, "rev-parse", "HEAD")

			env, d := approveEnv(t)
			done := make(chan error, 1)
			go func() {
				done <- approveCmd(env, []string{"push", "--repo", repo, "--timeout", "30"}, d, &bytes.Buffer{})
			}()
			row := openRow(t, env)
			for _, want := range []string{"topic", bare, "add the lamp", head} {
				if !strings.Contains(row.Approval.Text, want) {
					t.Errorf("no %q in\n%s", want, row.Approval.Text)
				}
			}
			if refs := gitT(t, bare, "for-each-ref"); refs != "" {
				t.Fatalf("pushed before the answer: %s", refs)
			}
			if _, err := env.AnswerApproval(row.ID, verb, row.Approval.Hash, "not today", "nest", api.ApprovalEvent(d.log, env.Now)); err != nil {
				t.Fatal(err)
			}
			err := <-done
			refs := gitT(t, bare, "for-each-ref", "--format=%(objectname) %(refname)")
			if verb == "approve" && (err != nil || refs != head+" refs/heads/topic") {
				t.Errorf("approve: %v, remote %q", err, refs)
			}
			if verb == "reject" && (err == nil || !strings.Contains(err.Error(), "not today") || refs != "") {
				t.Errorf("reject: %v, remote %q", err, refs)
			}
		})
	}
}

func TestApproveRunPassesTheExactText(t *testing.T) {
	dir := t.TempDir()
	f := filepath.Join(dir, "body.md")
	text := "Title\n\n$(touch pwned) `x` \"quoted\"\n"
	if err := os.WriteFile(f, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
	env, d := approveEnv(t)
	var out bytes.Buffer
	done := make(chan error, 1)
	go func() {
		done <- approveCmd(env, []string{"run", "--action", "mr", "--target", "demo", "--text-file", f, "--timeout", "30", "--", "printf", "%s", mission.TextArg}, d, &out)
	}()
	row := openRow(t, env)
	if _, err := env.AnswerApproval(row.ID, "approve", row.Approval.Hash, "", "nest", api.ApprovalEvent(d.log, env.Now)); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil || out.String() != text {
		t.Errorf("%v, got %q", err, out.String())
	}
	if err := approveCmd(env, []string{"run", "--action", "mr", "--target", "demo", "--text-file", f, "--", "true"}, d, &out); err == nil {
		t.Error("a command without the text must be refused")
	}
}

func TestApproveAnswerNeedsATerminal(t *testing.T) {
	env, d := approveEnv(t)
	f := filepath.Join(t.TempDir(), "mail.txt")
	if err := os.WriteFile(f, []byte("Hello"), 0o600); err != nil {
		t.Fatal(err)
	}
	a, err := env.PostApproval(mission.ApprovalSpec{Approval: mission.Approval{Action: "mail", Target: "a@example.com", File: f}, Timeout: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	d.stdin = strings.NewReader("approve\n")
	if err := approveCmd(env, []string{"answer", a.ID}, d, &bytes.Buffer{}); err == nil {
		t.Fatal("a session without a terminal approved")
	}
	d.tty = true
	var out bytes.Buffer
	if err := approveCmd(env, []string{"answer", a.ID}, d, &out); err != nil || !strings.Contains(out.String(), "Hello") {
		t.Fatalf("%v\n%s", err, out.String())
	}
	if got, _ := env.FindAsk(a.ID); got.State != "answered" || got.Answer.Surface != "cli" {
		t.Errorf("%+v", got.Answer)
	}
	if log, _ := os.ReadFile(d.log); !strings.Contains(string(log), a.Approval.Hash) {
		t.Errorf("no event with the hash: %s", log)
	}
}
