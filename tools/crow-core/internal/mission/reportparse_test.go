package mission

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/internal/brief"
)

// finishWith starts a research mission, writes md as report.v1.md and ends the run.
func finishWith(t *testing.T, md string) (Env, string, string, *fakeRunner) {
	t.Helper()
	env, root := newEnv(t)
	m, err := env.New(research("Compare push providers for the Android app."))
	if err != nil {
		t.Fatal(err)
	}
	r := &fakeRunner{ends: map[string]RunState{}}
	if _, err := env.Tick(r, 2); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, m.ID, "report.v1.md"), []byte(fmt.Sprintf(md, m.ID)), 0o600); err != nil {
		t.Fatal(err)
	}
	r.ends["r1"] = ended("done", 0)
	if _, err := env.Tick(r, 2); err != nil {
		t.Fatal(err)
	}
	return env, root, m.ID, r
}

const reportHead = "# Report\n\n```crow\ncontract: 1\nmission: %s\nkind: research\nphase: report\nversion: 1\n" +
	"summary: one provider\nconfidence: 80\nverdict: ready\n"

// item_461 AC1: a block that does not parse parks the mission with the error and its
// files, never plain failed.
func TestTickReportParseParks(t *testing.T) {
	env, root, id, _ := finishWith(t, reportHead+"colour: red\n```\n")
	got := show(t, env, id)
	if got.State != "waiting" {
		t.Fatalf("state = %s, want waiting", got.State)
	}
	for _, want := range []string{"report.v1.md did not parse", "colour", "Files: ", "report.v1.md"} {
		if !strings.Contains(got.Incident, want) {
			t.Errorf("incident misses %q: %s", want, got.Incident)
		}
	}
	b, _ := os.ReadFile(filepath.Join(root, id, "events.jsonl"))
	if !strings.Contains(string(b), `"cause":"report_parse"`) {
		t.Errorf("no report_parse incident:\n%s", b)
	}
}

// item_461 AC1: plain string artifacts and unknown question fields parse with a
// contract_slip incident; the mission ends as usual.
func TestTickSlipBlockFinishes(t *testing.T) {
	env, root, id, _ := finishWith(t, reportHead+"artifacts:\n  - /vault/crow/report.md\n```\n")
	if got := show(t, env, id); got.State != "done" {
		t.Fatalf("state = %s, incident %q", got.State, got.Incident)
	}
	b, _ := os.ReadFile(filepath.Join(root, id, "events.jsonl"))
	if !strings.Contains(string(b), `"cause":"contract_slip"`) || !strings.Contains(string(b), "artifacts[0]") {
		t.Errorf("no contract_slip incident naming the artifact:\n%s", b)
	}
}

// item_461 AC3: a reply reaches a parked mission, queues it, and its resume note names
// the parse error and the check command.
func TestReplyOpenQueuesAndResumes(t *testing.T) {
	env, root, id, r := finishWith(t, reportHead+"colour: red\n```\n")
	res, err := env.ReplyOpen(id, []string{"  keep   the second provider "}, "nest", 1)
	if err != nil {
		t.Fatal(err)
	}
	if res.File != "answers.v1.md" || show(t, env, id).State != "queued" {
		t.Fatalf("res = %+v, state %s", res, show(t, env, id).State)
	}
	b, err := os.ReadFile(filepath.Join(root, id, "answers.v1.md"))
	if err != nil || !strings.Contains(string(b), "keep the second provider") || !strings.Contains(string(b), "verb: msg") {
		t.Errorf("answers.v1.md = %q, %v", b, err)
	}
	if _, err := env.Tick(r, 2); err != nil {
		t.Fatal(err)
	}
	if len(r.dispatched) != 2 {
		t.Fatalf("not resumed: %d dispatches", len(r.dispatched))
	}
	note, err := os.ReadFile(filepath.Join(root, id, ResumeNote))
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"core could not read your last file", "colour", brief.CheckCommand, "keep the second provider"} {
		if !strings.Contains(string(note), want) {
			t.Errorf("resume note misses %q:\n%s", want, note)
		}
	}
}

func TestReplyOpenDoneAndRefusals(t *testing.T) {
	env, _, id, _ := finishWith(t, reportHead+"```\n")
	if _, err := env.ReplyOpen(id, []string{" "}, "nest", 0); err == nil {
		t.Error("empty reply accepted")
	}
	if _, err := env.ReplyOpen(id, []string{"go on"}, "nest", 2); err == nil || !strings.Contains(err.Error(), "v2") {
		t.Errorf("stale version: err = %v", err)
	}
	if _, err := env.ReplyOpen(id, []string{"go on"}, "nest", 0); err != nil {
		t.Fatalf("done mission: %v", err)
	}
	if _, err := env.ReplyOpen(id, []string{"again"}, "nest", 0); err == nil || !strings.Contains(err.Error(), "queued") {
		t.Errorf("queued mission: err = %v", err)
	}
}
