package land

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// script is a stage whose runs do what the test says. final is the review's message, repair what the
// repair run does in the worktree.
type script struct {
	f       *fake
	d       Deps
	kinds   []string // "review" and "build" runs in order
	prompts []string
	drafts  []Draft
	reply   Reply
	pushes  []string
}

func newScript(f *fake, final string, repair func(), runs ...Run) *script {
	s := &script{f: f, d: f.deps(runs...), reply: Reply{Open: true}}
	base := s.d.Stage.Dispatch
	s.d.Stage.Dispatch = func(project, label, kind, prompt, cwd string) error {
		s.kinds, s.prompts = append(s.kinds, kind), append(s.prompts, prompt)
		if kind == "build" && repair != nil {
			repair()
		}
		return base(project, label, kind, prompt, cwd)
	}
	if final != "" {
		s.d.Stage.Final = func(string) (string, error) { return final, nil }
	}
	s.d.Stage.Post = func(d Draft) (string, error) { s.drafts = append(s.drafts, d); return "ask1", nil }
	s.d.Stage.Reply = func(string) (Reply, error) { return s.reply, nil }
	s.d.Git = func(cwd string, args ...string) (string, error) {
		if args[0] == "push" {
			s.pushes = append(s.pushes, strings.Join(args, " "))
		}
		return Git(cwd, args...)
	}
	return s
}

func (s *script) tick(st Store) Report {
	s.f.t.Helper()
	rep, err := Tick(st, s.d)
	if err != nil || len(rep.Notes) > 0 && strings.Contains(strings.Join(rep.Notes, "\n"), " waits at ") {
		s.f.t.Fatalf("%+v %v", rep, err)
	}
	return rep
}

func (s *script) ran(want string) {
	s.f.t.Helper()
	if got := strings.Join(s.kinds, ","); got != want {
		s.f.t.Fatalf("runs %q, want %q", got, want)
	}
}

func (s *script) empty(st Store) {
	s.f.t.Helper()
	if w, err := st.Works(); err != nil || len(w) != 0 {
		s.f.t.Fatalf("still in the stage: %+v %v", w, err)
	}
}

func jobRun(f *fake) Run {
	r := f.run()
	r.Project = "job"
	return r
}

const blocked = `Here it is: {"verdict":"block","summary":"one bug","findings":[{"severity":"blocking","title":"off by one","path":"b.txt","line":3,"body":"Fix the bound."},{"severity":"nit","title":"name"}]}`

func TestCleanReviewLandsWithOneAgentRun(t *testing.T) { // AC1
	f := newFake(t, true)
	st := f.on("proj")
	s := newScript(f, "", nil, f.run())
	rep := s.tick(st)
	s.ran("review")
	if len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" || f.originMain() != f.head("main") || f.head("main") != f.head("run-1") {
		t.Fatalf("%+v", rep)
	}
	s.empty(st)
	if rep = s.tick(st); len(rep.Outcomes) != 0 {
		t.Fatalf("landed twice: %+v", rep)
	}
}

func TestBlockingReviewGetsOneRepair(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	s := newScript(f, blocked, func() { commit(t, f.wt, "fix.txt", "fixed\n") }, f.run())
	rep := s.tick(st)
	s.ran("review,build")
	if !strings.Contains(s.prompts[1], "- b.txt:3 off by one. Fix the bound.") || strings.Contains(s.prompts[1], "name") && strings.Contains(s.prompts[1], "nit") {
		t.Fatalf("repair prompt:\n%s", s.prompts[1])
	}
	if len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" || f.originMain() != f.head("run-1") {
		t.Fatalf("%+v", rep)
	}
}

func TestBlockedAndNotRepairedStops(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	main, origin := f.head("main"), f.originMain()
	s := newScript(f, blocked, nil, f.run())
	rep := s.tick(st)
	f.untouched(rep.Outcomes[0], StepReview, main, origin)
	s.empty(st)
}

func TestConflictGoesToRepair(t *testing.T) { // AC3
	f := newFake(t, true)
	st := f.on("proj")
	commit(t, f.wt, "a.txt", "run side\n")
	commit(t, f.repo, "a.txt", "main side\n")
	main, origin := f.head("main"), f.originMain()
	s := newScript(f, "", func() {
		if f.head("main") != main || f.originMain() != origin {
			t.Error("main moved before the repair")
		}
		if _, err := Git(f.wt, "rebase", "main"); err == nil {
			t.Error("no conflict to repair")
		}
		write(t, filepath.Join(f.wt, "a.txt"), "both sides\n")
		git(t, f.wt, "add", "a.txt")
		git(t, f.wt, "rebase", "--continue")
	}, f.run())
	rep := s.tick(st)
	s.ran("review,build")
	if !strings.Contains(s.prompts[1], "conflict in a.txt") || rep.Outcomes[0].State != "landed" || f.originMain() != f.head("main") {
		t.Fatalf("%+v\n%s", rep, s.prompts[1])
	}
	if b, _ := os.ReadFile(filepath.Join(f.repo, "a.txt")); string(b) != "both sides\n" {
		t.Fatalf("main holds %q", b)
	}
}

func TestRedCheckGoesToRepairOnce(t *testing.T) { // AC3
	for _, fixed := range []bool{true, false} {
		f := newFake(t, true)
		st := f.on("proj")
		main, origin := f.head("main"), f.originMain()
		s := newScript(f, "", func() { commit(t, f.wt, "fix.txt", "x\n") }, f.run())
		s.d.Check = func(_ []string, cwd string) (string, error) {
			if _, err := os.Stat(filepath.Join(cwd, "fix.txt")); err == nil && fixed {
				return "", nil
			}
			return "pytest: 2 failed", errors.New("exit 1")
		}
		rep := s.tick(st)
		s.ran("review,build")
		if !strings.Contains(s.prompts[1], "pytest: 2 failed") || len(rep.Outcomes) != 1 {
			t.Fatalf("%+v\n%s", rep, s.prompts[1])
		}
		if fixed {
			if rep.Outcomes[0].State != "landed" {
				t.Fatalf("%+v", rep)
			}
			continue
		}
		f.untouched(rep.Outcomes[0], StepCheck, main, origin)
	}
}

func TestWorkBranchStopsAtTheDraft(t *testing.T) { // AC2
	f := newFake(t, true)
	st := f.on("job")
	origin := f.originMain()
	s := newScript(f, `{"verdict":"pass","summary":"Clean.","findings":[],"mr":{"title":"new[TXT]: b","description":"Ajoute b."}}`, nil, jobRun(f))
	rep := s.tick(st)
	if len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "drafted" || len(s.drafts) != 1 || len(s.pushes) != 0 {
		t.Fatalf("%+v drafts %+v pushes %v", rep, s.drafts, s.pushes)
	}
	doc, err := os.ReadFile(s.drafts[0].Doc)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"new[TXT]: b", "Ajoute b.", "Clean.", "No check is declared", "chg[TXT]: b.txt"} {
		if !strings.Contains(string(doc), want) {
			t.Errorf("draft lacks %q:\n%s", want, doc)
		}
	}
	remoteBranch := func() bool {
		_, err := Git(f.origin, "rev-parse", "--verify", "-q", "refs/heads/run-1")
		return err == nil
	}
	s.tick(st) // the ask is open: nothing happens
	if len(s.drafts) != 1 || len(s.pushes) != 0 || remoteBranch() || f.originMain() != origin {
		t.Fatalf("pushed before the answer: %v", s.pushes)
	}
	s.reply = Reply{Pick: 1, Nest: true}
	tip := f.head("run-1")
	rep = s.tick(st)
	if len(s.pushes) != 1 || rep.Outcomes[0].State != "pushed" || git(t, f.origin, "rev-parse", "run-1") != tip || f.originMain() != origin {
		t.Fatalf("%+v %v", rep, s.pushes)
	}
	s.empty(st)
}

func TestWorkBranchStaysLocalWithoutTheOwnersPick(t *testing.T) { // AC2
	for name, c := range map[string]struct {
		reply Reply
		moved bool
	}{
		"kept local":           {reply: Reply{Pick: 2, Nest: true}},
		"dropped":              {},
		"answered by a script": {reply: Reply{Pick: 1}},
		"moved since":          {reply: Reply{Pick: 1, Nest: true}, moved: true},
	} {
		t.Run(name, func(t *testing.T) {
			f := newFake(t, true)
			st := f.on("job")
			s := newScript(f, "", nil, jobRun(f))
			s.tick(st)
			if c.moved {
				commit(t, f.wt, "late.txt", "late\n")
			}
			s.reply = c.reply
			s.tick(st)
			if len(s.drafts) != 1 || len(s.pushes) != 0 {
				t.Fatalf("drafts %d pushes %v", len(s.drafts), s.pushes)
			}
			s.empty(st)
		})
	}
}

func TestReviewWithoutAVerdictNeverPasses(t *testing.T) {
	for _, final := range []string{"looks good", "{}", `{"verdict":"maybe"}`, `{"verdict":"pass"`} {
		f := newFake(t, true)
		st := f.on("proj")
		main, origin := f.head("main"), f.originMain()
		rep := newScript(f, final, nil, f.run()).tick(st)
		f.untouched(rep.Outcomes[0], StepReview, main, origin)
	}
	if v, err := ParseVerdict(`{"verdict":"pass","findings":[{"severity":"blocking"}]}`); err != nil || !v.blocks() {
		t.Fatalf("a blocking finding passed: %+v %v", v, err)
	}
}

func TestStageWaitsForSlotsAndRuns(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	s := newScript(f, "", nil, f.run())
	busy := 2
	s.d.Stage.Slots = func() (int, int, error) { return busy, 2, nil }
	s.tick(st)
	s.ran("")
	busy = 0
	status, label := "limit", ""
	s.d.Stage.Dispatch = func(_, l, kind, _, _ string) error { s.kinds, label = append(s.kinds, kind), l; return nil }
	s.d.Finished = func() ([]Run, error) {
		return []Run{{RunID: "v", Project: "proj", Label: label, Status: status}, f.run()}, nil
	}
	s.tick(st)
	s.tick(st) // cut by a limit: it resumes, no second review
	s.ran("review")
	status = "failed"
	if rep := s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].Step != StepReview {
		t.Fatalf("%+v", rep)
	}
	s.empty(st)
}

func TestFailedDispatchIsTriedAgain(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	s := newScript(f, "", nil, f.run())
	ok := s.d.Stage.Dispatch
	s.d.Stage.Dispatch = func(string, string, string, string, string) error { return ErrHeld }
	if rep, err := Tick(st, s.d); err != nil || len(rep.Outcomes) != 0 || len(rep.Notes) != 1 {
		t.Fatalf("%+v %v", rep, err)
	}
	s.d.Stage.Dispatch = ok
	if rep := s.tick(st); len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" {
		t.Fatalf("%+v", rep)
	}
}

func TestAddLandsABranchByHand(t *testing.T) {
	f := newFake(t, true)
	st := NewStore(f.home) // landing is off for the project
	now := time.Date(2026, 12, 23, 8, 0, 0, 0, time.UTC)
	for _, bad := range []string{"main", "nope"} {
		if _, err := st.Add(personal(f), bad, now); err == nil {
			t.Errorf("%s accepted", bad)
		}
	}
	git(t, f.repo, "branch", "bare", "run-1")
	if _, err := st.Add(personal(f), "bare", now); err == nil || !strings.Contains(err.Error(), "git worktree add") {
		t.Errorf("no worktree: %v", err)
	}
	if _, err := st.Add(personal(f), "run-1", now); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Add(personal(f), "run-1", now); err == nil {
		t.Error("added twice")
	}
	s := newScript(f, "", nil)
	rep := s.tick(st)
	if len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "landed" || !strings.Contains(rep.Outcomes[0].Line(), "branch run-1 landed") {
		t.Fatalf("%+v", rep)
	}
	s.empty(st)
}

func TestHookRunsAfterTheLandingAndNeverUndoesIt(t *testing.T) {
	f := newFake(t, true)
	st := f.on("proj")
	s := newScript(f, "", nil, f.run())
	p := personal(f)
	p.Hook = []string{"make install"}
	s.d.Projects = func() ([]Project, error) { return []Project{p}, nil }
	s.d.Stage.Hook = func(cmds []string, cwd string) (string, error) {
		if len(Work()) != 0 {
			t.Error("the hook runs inside the landing: a restart it asks for would wait for itself")
		}
		if cwd != f.repo || cmds[0] != "make install" || f.head("main") != f.head("run-1") {
			t.Errorf("hook %v in %s", cmds, cwd)
		}
		return "failed: make install", errors.New("exit 1")
	}
	rep := s.tick(st)
	if rep.Outcomes[0].State != "landed" || !strings.Contains(strings.Join(rep.Notes, "\n"), "failed: make install") || f.originMain() != f.head("run-1") {
		t.Fatalf("%+v", rep)
	}
}

func TestHalfDoneRepairNeverLands(t *testing.T) { // AC3
	f := newFake(t, true)
	st := f.on("proj")
	commit(t, f.wt, "a.txt", "run side\n")
	commit(t, f.repo, "a.txt", "main side\n")
	main, origin := f.head("main"), f.originMain()
	s := newScript(f, "", func() { _, _ = Git(f.wt, "rebase", "main") }, f.run()) // left in the conflict
	rep := s.tick(st)
	s.ran("review,build")
	if len(rep.Outcomes) != 1 || rep.Outcomes[0].State != "needs" || f.head("main") != main || f.originMain() != origin {
		t.Fatalf("%+v", rep)
	}
	s.empty(st)
}

// crow-runs dispatch refuses a prompt that asks for a push or a merge: the stage's own must pass.
func TestPromptsPassTheDispatchGate(t *testing.T) {
	bin, err := filepath.Abs("../../../../bin")
	if err != nil {
		t.Fatal(err)
	}
	w := Item{Project: "p", Branch: "run-1", Main: "main", Ref: "item_1", Step: StepRebase, Cause: "conflict in a.txt"}
	for _, scope := range []string{"personal", "work"} {
		for name, prompt := range map[string]string{
			"review": reviewPrompt("/h", w, Project{Name: "p", Scope: scope}, "main"), "repair": repairPrompt("/h", w)} {
			cmd := exec.Command("python3", "-c", "import sys; sys.path.insert(0, sys.argv[1]); import crow_route; "+
				"print(crow_route.outward_asks(sys.stdin.read(), personal=sys.argv[2] == 'personal'))", bin, scope)
			cmd.Stdin = strings.NewReader(prompt)
			out, err := cmd.CombinedOutput()
			if err != nil || strings.TrimSpace(string(out)) != "[]" {
				t.Errorf("%s %s refused: %s %v", scope, name, out, err)
			}
		}
	}
}

func TestReviewKindFollowsTheComplexityOnMain(t *testing.T) { // item_527
	root := t.TempDir()
	dir := filepath.Join(root, "logics", "backlog")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for name, size := range map[string]string{"item_1_a": "Low", "item_2_b": "High", "item_12_c": "Medium"} {
		if err := os.WriteFile(filepath.Join(dir, name+".md"), []byte("## "+name+"\n> Complexity: "+size+"\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	for ref, want := range map[string]string{"item_1_a": ReviewLow, "item_1": ReviewLow, "item_2_b": "review", "item_12": "review", "item_9": "review", "": "review"} {
		if got := reviewKind(root, ref); got != want {
			t.Errorf("%q: %s, want %s", ref, got, want)
		}
	}
	if got := reviewKind("", "item_1"); got != "review" {
		t.Error(got)
	}
}
