package mission

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"crow-core/contract"
	"crow-core/internal/brief"
)

func steerNote(t *testing.T, env Env, id, text string) SteerResult {
	t.Helper()
	res, err := env.Steer(id, text, "cli")
	if err != nil {
		t.Fatal(err)
	}
	return res
}

func read(t *testing.T, root, id, name string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(root, id, name))
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

// requeue puts a running mission back in the queue, as the end of a round does.
func requeue(t *testing.T, env Env, id string) {
	t.Helper()
	for _, s := range []contract.StateData{{From: "running", To: "waiting"}, {From: "waiting", To: "queued"}} {
		if err := env.append(id, "core", "state", env.Now().Format(time.RFC3339), s); err != nil {
			t.Fatal(err)
		}
	}
}

func TestSteerRefusals(t *testing.T) {
	env, _ := newEnv(t)
	m, err := env.New(research("compare push providers"))
	if err != nil {
		t.Fatal(err)
	}
	id := m.ID
	if _, err := env.Steer(id, " \n ", "cli"); err == nil {
		t.Error("empty note accepted")
	}
	if _, err := env.Steer(id, "x", "moon"); err == nil {
		t.Error("unknown surface accepted")
	}
	if _, err := env.Cancel(id, "", "cli", func(string) {}); err != nil {
		t.Fatal(err)
	}
	if _, err := env.Steer(id, "late", "cli"); err == nil {
		t.Error("note on a cancelled mission accepted")
	}
	linked, _, err := env.Ensure(Link{Project: "demo", Logics: "item_203", EndState: "it works"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := env.Steer(linked.ID, "nobody reads this", "cli"); err == nil {
		t.Error("note on a linked mission accepted")
	}
}

func TestSteerWritesTheNoteAndTheEvent(t *testing.T) {
	env, root := newEnv(t)
	id, _ := startOne(t, env)
	if res := steerNote(t, env, id, "Skip the\npaid ones."); res.Notes != 1 || res.Unread != 1 {
		t.Errorf("result = %+v", res)
	}
	if got := read(t, root, id, brief.SteerFile); !strings.Contains(got, `"text":"Skip the paid ones."`) {
		t.Errorf("steer.jsonl = %s", got)
	}
	if e := lastEvent(t, root, id); e.Type != "steer" || e.Actor != "owner" {
		t.Errorf("last event = %+v", e)
	}
	if got := show(t, env, id); got.State != "running" {
		t.Errorf("state = %s", got.State)
	}
}

// AC2: a cold round shows a note at the top of its brief, the round after does not.
func TestSteerShowsOnceInTheBrief(t *testing.T) {
	env, root, id, m, k := answered(t)
	steerNote(t, env, id, "Look at Berlin too.")
	r := &seqRunner{refuse: map[int]*DispatchError{1: {Code: "too_many_runs"}}}
	if _, err := env.resume(r, m, k, true, false); err == nil {
		t.Fatal("refused dispatch gave no error")
	}
	if _, err := env.resume(r, m, k, true, false); err != nil {
		t.Fatal(err)
	}
	b := read(t, root, id, "brief.md")
	at, goal := strings.Index(b, "## Owner steer"), strings.Index(b, "## Goal")
	if at < 0 || at > goal || !strings.Contains(b, "Look at Berlin too.") {
		t.Fatalf("a refused dispatch lost the note, or it is not at the top:\n%s", b)
	}
	requeue(t, env, id)
	if _, err := env.resume(r, m, k, true, false); err != nil {
		t.Fatal(err)
	}
	if b := read(t, root, id, "brief.md"); strings.Contains(b, "Owner steer") || strings.Contains(b, "Berlin") {
		t.Error("the note shows twice")
	}
}

func TestSteerShowsOnceInTheResume(t *testing.T) {
	env, root, id, m, k := answered(t)
	steerNote(t, env, id, "Look at Berlin too.")
	r := &seqRunner{}
	for i, want := range []bool{true, false} {
		if _, err := env.resume(r, m, k, false, false); err != nil {
			t.Fatal(err)
		}
		b := read(t, root, id, ResumeNote)
		if got := strings.HasPrefix(b, "# Resume\n\n## Owner steer\n"); got != want || strings.Contains(b, "Berlin") != want {
			t.Errorf("round %d: steer shown = %v, want %v\n%s", i+1, got, want, b)
		}
		requeue(t, env, id)
	}
	// A note written after the mark is unread, the first stays read.
	if res := steerNote(t, env, id, "Then Paris."); res.Notes != 2 || res.Unread != 1 {
		t.Errorf("result = %+v", res)
	}
}

// A continue refused by cdx starts cold in the same tick: the brief holds the note.
func TestSteerSurvivesAColdFallback(t *testing.T) {
	env, root, id, m, k := answered(t)
	steerNote(t, env, id, "Look at Berlin too.")
	r := &seqRunner{refuse: map[int]*DispatchError{1: {Code: "continue_run_not_found"}}}
	if _, err := env.resume(r, m, k, false, false); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(read(t, root, id, "brief.md"), "Look at Berlin too.") {
		t.Error("the cold brief misses the note")
	}
}

func TestSteerDamagedFilesNeverBlockARound(t *testing.T) {
	dir := t.TempDir()
	for name, s := range map[string]string{brief.SteerFile: "not json\n{\"at\":\"a\",\"text\":\"ok\"}\n{\"at\":", brief.SteerRead: "x"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(s), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	got, err := brief.ReadSteer(dir)
	if err != nil || len(got) != 2 || got[0].Text != "not json" || got[1].Text != "ok" || got[0].Read {
		t.Errorf("notes = %+v, %v", got, err)
	}
}
