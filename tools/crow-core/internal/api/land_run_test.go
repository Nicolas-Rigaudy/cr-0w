package api

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"crow-core/contract"
	"crow-core/internal/land"
)

// landServer serves finished runs of a personal project "demo" and a work project "job":
// a repo on main with a bare remote and the run's worktree one commit ahead on item-7.
// Check blocks until release is closed when hold is set.
type landFix struct {
	s              *Server
	repo, bare, wt string
	home           string
	release        chan struct{}
	checkStarted   chan struct{}
	checkOnce      sync.Once
}

func landServer(t *testing.T, hold bool) *landFix {
	t.Helper()
	t.Setenv("GIT_AUTHOR_NAME", "t")
	t.Setenv("GIT_AUTHOR_EMAIL", "t@example.invalid")
	t.Setenv("GIT_COMMITTER_NAME", "t")
	t.Setenv("GIT_COMMITTER_EMAIL", "t@example.invalid")
	t.Setenv("GIT_CONFIG_GLOBAL", "/dev/null")
	tmp := t.TempDir()
	f := &landFix{bare: filepath.Join(tmp, "remote.git"), repo: filepath.Join(tmp, "repo"), wt: filepath.Join(tmp, "repo.wt", "item-7"),
		home: filepath.Join(tmp, "home"), release: make(chan struct{}), checkStarted: make(chan struct{})}
	gitT(t, tmp, "init", "-q", "--bare", "-b", "main", f.bare)
	gitT(t, tmp, "init", "-q", "-b", "main", f.repo)
	gitT(t, f.repo, "commit", "-q", "--allow-empty", "-m", "base")
	gitT(t, f.repo, "remote", "add", "origin", f.bare)
	gitT(t, f.repo, "push", "-q", "origin", "main")
	gitT(t, f.repo, "worktree", "add", "-q", "-b", "item-7", f.wt, "main")
	gitT(t, f.wt, "commit", "-q", "--allow-empty", "-m", "run work")
	tip := gitT(t, f.wt, "log", "--oneline", "-1")
	s, _, _ := liveServer(t, nil)
	run := func(id, project string) map[string]any {
		return map[string]any{"run_id": id, "project": project, "account": "main", "status": "done", "label": "fix",
			"ended_at": "2026-11-10T08:00:00Z", "cwd": f.wt,
			"shipping": map[string]any{"branch": "item-7", "main": "main", "remote": "origin",
				"unpushed": 1.0, "unlanded": 1.0, "to_push": []any{tip}}}
	}
	empty := run("c0de0003", "demo")
	empty["shipping"] = map[string]any{"branch": "item-8", "main": "main", "unpushed": 0.0, "unlanded": 0.0}
	data := map[string]any{
		"projects": map[string]any{"projects": []any{
			map[string]any{"name": "demo", "scope": "personal", "path": f.repo, "check": []any{"make check"}},
			map[string]any{"name": "job", "scope": "work", "path": f.repo}}},
		"dispatch": map[string]any{"agents": []any{}, "finished": []any{run("c0de0001", "demo"), run("c0de0002", "job"), empty}},
	}
	for name, v := range data {
		b, _ := json.Marshal(v)
		s.ext[name].src.Fetch = func() (any, error) {
			var out any
			return out, json.Unmarshal(b, &out)
		}
		s.Refresh(name)
	}
	s.SetLand(land.NewStore(f.home), land.Deps{
		Finished: s.FinishedRuns,
		Projects: s.RegistryProjects,
		Check: func([]string, string) (string, error) {
			f.checkOnce.Do(func() { close(f.checkStarted) })
			if hold {
				<-f.release
			}
			return "", nil
		},
		Prepush: func(string, string) (string, error) { return "", nil },
		Now:     func() time.Time { return time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC) },
	})
	f.s = s
	return f
}

func (f *landFix) item(t *testing.T, run string) contract.WorkItem {
	t.Helper()
	sec, err := f.s.work()
	if err != nil {
		t.Fatal(err)
	}
	for _, it := range sec.Data.([]contract.WorkItem) {
		if it.Source.Ref == run {
			return it
		}
	}
	t.Fatalf("no work item for run %s", run)
	return contract.WorkItem{}
}

// AC2, AC4 (item_499): one tap lands the run on local and remote main, answered at once
// while the check runs; the row shows landing, then the run turns done with the commit.
func TestLandRunLandsOnMain(t *testing.T) {
	f := landServer(t, true)
	if it := f.item(t, "c0de0001"); it.State != "needs" || it.Land == nil || it.Push != nil {
		t.Fatalf("before: %+v", it)
	}
	done := make(chan *strings.Builder)
	go func() {
		w := do(t, f.s, post("/api/dispatch/c0de0001/land", ""))
		b := &strings.Builder{}
		b.WriteString(w.Body.String())
		if w.Code != 202 {
			b.WriteString(" status " + w.Result().Status)
		}
		done <- b
	}()
	select {
	case b := <-done:
		if strings.Contains(b.String(), "status") {
			t.Fatalf("land: %s", b)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the request waited for the check")
	}
	<-f.checkStarted
	if it := f.item(t, "c0de0001"); it.Land == nil || it.Land.State != "landing" || it.Land.Step != land.StepCheck || it.Land.Since == "" || !strings.HasPrefix(it.Why, "Landing 1 commit from item-7") {
		t.Errorf("during: %+v", it)
	}
	if w := do(t, f.s, post("/api/dispatch/c0de0001/land", "")); w.Code != 202 || !strings.Contains(w.Body.String(), "is landing") {
		t.Errorf("second tap: status %d, want 202: %s", w.Code, w.Body)
	}
	close(f.release)
	f.s.lands.runs.Wait()
	tip := gitT(t, f.wt, "rev-parse", "HEAD")
	if gitT(t, f.repo, "rev-parse", "main") != tip || gitT(t, f.bare, "rev-parse", "main") != tip {
		t.Error("main and origin/main do not carry the run's commit")
	}
	outs, err := land.NewStore(f.home).Outcomes()
	if err != nil || outs["c0de0001"].State != "landed" {
		t.Fatalf("outcome %+v %v", outs["c0de0001"], err)
	}
	ev := logLines(t, f.s.o.ActionLog)
	if len(ev) != 2 || ev[0].Action != "run_land" || !ev[1].OK || !strings.Contains(ev[1].Message, "landed on main") {
		t.Errorf("log = %+v", ev)
	}
}

// AC4: unknown run, work project and a run with nothing to land are refused, nothing moves.
func TestLandRunRefusals(t *testing.T) {
	f := landServer(t, false)
	before := gitT(t, f.bare, "rev-parse", "main")
	for run, code := range map[string]int{"nope": 404, "c0de0002": 403, "c0de0003": 409} {
		if w := do(t, f.s, post("/api/dispatch/"+run+"/land", "")); w.Code != code {
			t.Errorf("%s: status %d, want %d: %s", run, w.Code, code, w.Body)
		}
	}
	if gitT(t, f.bare, "rev-parse", "main") != before || gitT(t, f.repo, "rev-parse", "main") != before {
		t.Error("a refused landing moved main")
	}
	if ev := logLines(t, f.s.o.ActionLog); len(ev) != 0 {
		t.Errorf("refused landings logged %+v", ev)
	}
}

// AC3 (item_543): right after a core restart the projects are not read yet. Land says so and
// never names the scope, then lands once they are loaded.
func TestLandRunBeforeTheProjectsAreLoaded(t *testing.T) {
	f := landServer(t, false)
	e := f.s.ext["projects"]
	fetch, data := e.src.Fetch, e.data
	hold := make(chan struct{})
	e.mu.Lock()
	e.src.Fetch = func() (any, error) { <-hold; return fetch() }
	e.have, e.data, e.ran = false, nil, time.Time{}
	e.mu.Unlock()
	w := do(t, f.s, post("/api/dispatch/c0de0001/land", ""))
	if w.Code != 503 || !strings.Contains(w.Body.String(), "still loading") || strings.Contains(w.Body.String(), "personal") {
		t.Errorf("while loading: %d %s", w.Code, w.Body)
	}
	close(hold)
	e.mu.Lock()
	e.have, e.data = true, data
	e.mu.Unlock()
	if w := do(t, f.s, post("/api/dispatch/c0de0001/land", "")); w.Code != 202 {
		t.Errorf("once loaded: %d %s", w.Code, w.Body)
	}
	f.s.lands.runs.Wait()
}

// AC3: a red check stops the landing, main is untouched, the row names step and reason.
func TestLandRunStopped(t *testing.T) {
	f := landServer(t, false)
	f.s.lands.d.Check = func([]string, string) (string, error) { return "FAIL go test ./...", errCheck }
	before := gitT(t, f.bare, "rev-parse", "main")
	if w := do(t, f.s, post("/api/dispatch/c0de0001/land", "")); w.Code != 202 {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	f.s.lands.runs.Wait()
	if gitT(t, f.bare, "rev-parse", "main") != before || gitT(t, f.repo, "rev-parse", "main") != before {
		t.Error("a stopped landing moved main")
	}
	// The dispatch section reads the outcome from the landings log (crow-runs); feed it here.
	o, _ := land.NewStore(f.home).Outcomes()
	f.s.ext["dispatch"].src.Fetch = func() (any, error) {
		m := map[string]any{"agents": []any{}, "finished": []any{map[string]any{"run_id": "c0de0001", "project": "demo",
			"status": "done", "label": "fix", "ended_at": "2026-11-10T08:00:00Z", "cwd": f.wt,
			"land":     map[string]any{"state": o["c0de0001"].State, "step": o["c0de0001"].Step, "reason": o["c0de0001"].Reason},
			"shipping": map[string]any{"branch": "item-7", "main": "main", "unpushed": 1.0, "unlanded": 1.0}}}}
		return m, nil
	}
	f.s.Refresh("dispatch")
	it := f.item(t, "c0de0001")
	if it.State != "needs" || it.Land == nil || it.Land.State != "stopped" || it.Land.Step != "check" || !strings.HasPrefix(it.Why, "Landing stopped at the checks") {
		t.Errorf("row = %+v land %+v", it, it.Land)
	}
}

var errCheck = &checkErr{}

type checkErr struct{}

func (*checkErr) Error() string { return "exit status 1" }

// A tap while a core restart waits is kept, and lands once the hold is gone (item_542, item_550).
func TestLandRunWaitsForTheRestart(t *testing.T) {
	f := landServer(t, false)
	before := gitT(t, f.bare, "rev-parse", "main")
	land.Hold(true)
	defer land.Hold(false)
	w := do(t, f.s, post("/api/dispatch/c0de0001/land", ""))
	if w.Code != 202 || !strings.Contains(w.Body.String(), "waits for the core restart. It lands by itself") {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if it := f.item(t, "c0de0001"); it.State != "needs" || it.Land == nil || it.Land.State != "queued" || it.Land.Reason != "for the core restart" || it.Land.Since == "" {
		t.Errorf("row %+v land %+v", it, it.Land)
	}
	f.s.DrainTaps()
	f.s.lands.runs.Wait()
	if gitT(t, f.bare, "rev-parse", "main") != before {
		t.Fatal("landed while the restart waits")
	}
	land.Hold(false)
	// The new core knows the tap from the stage file alone.
	f.s.SetLand(land.NewStore(f.home), f.s.lands.d)
	f.s.DrainTaps()
	f.s.lands.runs.Wait()
	if gitT(t, f.bare, "rev-parse", "main") != gitT(t, f.wt, "rev-parse", "HEAD") {
		t.Error("the tap was lost")
	}
}

// Taps during a landing wait behind it by name, then land by themselves in tap order (item_550).
func TestLandRunQueuesBehindTheLandingUnderWay(t *testing.T) {
	f := landServer(t, true)
	e := f.s.ext["dispatch"]
	v, err := e.src.Fetch()
	if err != nil {
		t.Fatal(err)
	}
	m := v.(map[string]any)
	first := m["finished"].([]any)[0].(map[string]any)
	first["label"] = "first-fix"
	for _, id := range []string{"c0de0009", "c0de0008"} { // tapped in this order
		wt := f.wt + id
		gitT(t, f.repo, "worktree", "add", "-q", "-b", "b-"+id, wt, "main")
		gitT(t, wt, "commit", "-q", "--allow-empty", "-m", id)
		m["finished"] = append(m["finished"].([]any), map[string]any{"run_id": id, "project": "demo", "account": "main", "status": "done",
			"label": "fix-" + id[7:], "ended_at": "2026-11-10T08:00:00Z", "cwd": wt,
			"shipping": map[string]any{"branch": "b-" + id, "main": "main", "remote": "origin", "unpushed": 1.0, "unlanded": 1.0}})
	}
	e.src.Fetch = func() (any, error) { return m, nil }
	f.s.Refresh("dispatch")
	tap := func(id string) string {
		w := do(t, f.s, post("/api/dispatch/"+id+"/land", ""))
		if w.Code != 202 {
			t.Fatalf("%s: %d %s", id, w.Code, w.Body)
		}
		return w.Body.String()
	}
	tap("c0de0001")
	<-f.checkStarted
	name := f.item(t, "c0de0001").Title
	if body := tap("c0de0009"); !strings.Contains(body, "waits behind "+name) {
		t.Errorf("second tap: %s", body)
	}
	tap("c0de0008")
	if it := f.item(t, "c0de0009"); it.Land.State != "queued" || it.Land.Reason != "behind "+name {
		t.Errorf("second row: %+v", it.Land)
	}
	if it := f.item(t, "c0de0008"); it.Land.Reason != "behind "+f.item(t, "c0de0009").Title || strings.Contains(it.Why, "c0de") {
		t.Errorf("third row: %q %+v", it.Why, it.Land)
	}
	close(f.release)
	f.s.lands.runs.Wait()
	log := gitT(t, f.bare, "log", "--format=%s", "main")
	if log != "c0de0008\nc0de0009\nrun work\nbase" {
		t.Errorf("order on main:\n%s", log)
	}
}

// The owner's tap never lands the half-finished commits of a repair: it waits for it (item_529).
func TestLandRunWaitsForARepair(t *testing.T) {
	f := landServer(t, false)
	st := land.NewStore(f.home)
	if err := os.MkdirAll(filepath.Dir(st.Stage), 0o755); err != nil {
		t.Fatal(err)
	}
	stage := func(state string) {
		t.Helper()
		if err := os.WriteFile(st.Stage, []byte(`{"work":[{"id":"c0de0001","project":"demo","branch":"item-7","cwd":"`+f.wt+`","main":"main","state":"`+state+`"}]}`), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	before := gitT(t, f.bare, "rev-parse", "main")
	stage("repairing")
	if w := do(t, f.s, post("/api/dispatch/c0de0001/land", "")); w.Code != 202 || !strings.Contains(w.Body.String(), "for the repair of its branch") {
		t.Errorf("during a repair: %d %s", w.Code, w.Body)
	}
	f.s.lands.runs.Wait()
	if gitT(t, f.bare, "rev-parse", "main") != before {
		t.Error("main moved")
	}
	stage("reviewing") // a tap needs no review
	if w := do(t, f.s, post("/api/dispatch/c0de0001/land", "")); w.Code != 202 {
		t.Errorf("during a review: %d %s", w.Code, w.Body)
	}
	f.s.lands.runs.Wait()
	if gitT(t, f.bare, "rev-parse", "main") == before {
		t.Error("not landed")
	}
}

// item_554: a tap stopped by an uncommitted file in the main checkout says what it waits for, then lands.
func TestLandRunWaitsForACleanMain(t *testing.T) {
	f := landServer(t, false)
	if err := os.WriteFile(filepath.Join(f.wt, "a.txt"), []byte("a\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	gitT(t, f.wt, "add", "a.txt")
	gitT(t, f.wt, "commit", "-q", "-m", "a")
	mine := filepath.Join(f.repo, "a.txt")
	if err := os.WriteFile(mine, []byte("mine\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if w := do(t, f.s, post("/api/dispatch/c0de0001/land", "")); w.Code != 202 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	f.s.lands.runs.Wait()
	if it := f.item(t, "c0de0001"); it.Land == nil || it.Land.State != "queued" || !strings.HasPrefix(it.Land.Reason, "for a clean main checkout (not committed there: a.txt) until ") {
		t.Fatalf("row %+v land %+v", it, it.Land)
	}
	os.Remove(mine)
	f.s.DrainTaps()
	f.s.lands.runs.Wait()
	if gitT(t, f.bare, "rev-parse", "main") != gitT(t, f.wt, "rev-parse", "HEAD") {
		t.Error("not landed once clean")
	}
}

// item_554: each waiting tap gets its try, also when an earlier one still waits for a clean main checkout.
func TestLandRunTriesEveryWaitingTap(t *testing.T) {
	f := landServer(t, false)
	e := f.s.ext["dispatch"]
	v, err := e.src.Fetch()
	if err != nil {
		t.Fatal(err)
	}
	m := v.(map[string]any)
	wt := f.wt + "-b"
	gitT(t, f.repo, "worktree", "add", "-q", "-b", "item-9", wt, "main")
	m["finished"] = append(m["finished"].([]any), map[string]any{"run_id": "c0de0009", "project": "demo", "account": "main",
		"status": "done", "label": "fix-9", "ended_at": "2026-11-10T08:00:00Z", "cwd": wt,
		"shipping": map[string]any{"branch": "item-9", "main": "main", "remote": "origin", "unpushed": 1.0, "unlanded": 1.0}})
	e.src.Fetch = func() (any, error) { return m, nil }
	f.s.Refresh("dispatch")
	for dir, name := range map[string]string{f.wt: "a.txt", wt: "b.txt"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("run\n"), 0o644); err != nil {
			t.Fatal(err)
		}
		gitT(t, dir, "add", name)
		gitT(t, dir, "commit", "-q", "-m", name)
		if err := os.WriteFile(filepath.Join(f.repo, name), []byte("mine\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	waits := func(id, file string) {
		t.Helper()
		if it := f.item(t, id); it.Land == nil || !strings.HasPrefix(it.Land.Reason, "for a clean main checkout (not committed there: "+file+") until ") {
			t.Fatalf("row %+v land %+v", it, it.Land)
		}
	}
	for _, id := range []string{"c0de0001", "c0de0009"} { // tapped in this order
		if w := do(t, f.s, post("/api/dispatch/"+id+"/land", "")); w.Code != 202 {
			t.Fatalf("%s: %d %s", id, w.Code, w.Body)
		}
		f.s.lands.runs.Wait()
	}
	waits("c0de0001", "a.txt")
	waits("c0de0009", "b.txt")
	os.Remove(filepath.Join(f.repo, "b.txt")) // only the second becomes clean
	f.s.DrainTaps()
	f.s.lands.runs.Wait()
	if gitT(t, f.bare, "rev-parse", "main") != gitT(t, wt, "rev-parse", "HEAD") {
		t.Error("the second tap did not land")
	}
	waits("c0de0001", "a.txt")
	os.Remove(filepath.Join(f.repo, "a.txt"))
	f.s.DrainTaps()
	f.s.lands.runs.Wait()
	if gitT(t, f.bare, "rev-parse", "main") != gitT(t, f.wt, "rev-parse", "HEAD") {
		t.Error("the first tap did not land once clean")
	}
}
