package work

import (
	"bytes"
	"encoding/json"
	"flag"
	"os"
	"path/filepath"
	"testing"
	"time"

	"crow-core/contract"
	"crow-core/internal/testfix"
)

var update = flag.Bool("update", false, "rewrite the work record fixture")

// record is the contract record fixture the feed of testdata/feed.json must match.
var record = filepath.Join(testfix.Repo(), "logics", "specs", "core_contract", "fixtures", "records", "work.json")

var now = time.Date(2026, 11, 13, 12, 0, 0, 0, time.UTC)

// fixture is testdata/feed.json: one body per script section plus missions and inbox.
type fixture struct {
	Projects map[string]any       `json:"projects"`
	Dispatch map[string]any       `json:"dispatch"`
	Sessions map[string]any       `json:"sessions"`
	MRs      map[string]any       `json:"mrs"`
	Missions []contract.Mission   `json:"missions"`
	Inbox    []contract.InboxItem `json:"inbox"`
}

func build(t *testing.T) []contract.WorkItem {
	t.Helper()
	b, err := os.ReadFile("testdata/feed.json")
	if err != nil {
		t.Fatal(err)
	}
	var f fixture
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	return Build(Input{Projects: f.Projects, Dispatch: f.Dispatch, Sessions: f.Sessions, MRs: f.MRs,
		Missions: f.Missions, Inbox: f.Inbox, Now: now})
}

// TestRecord keeps the contract record fixture equal to the feed (go test -update).
func TestRecord(t *testing.T) {
	got, err := json.MarshalIndent(build(t), "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	got = append(got, '\n')
	if *update {
		if err := os.WriteFile(record, got, 0o644); err != nil {
			t.Fatal(err)
		}
		return
	}
	if !bytes.Equal(got, testfix.Read(t, record)) {
		t.Errorf("feed differs from %s (go test -update to rewrite)", record)
	}
}

func feed(t *testing.T) map[string]contract.WorkItem {
	t.Helper()
	items := build(t)
	out := map[string]contract.WorkItem{}
	for _, it := range items {
		if _, dup := out[it.ID]; dup {
			t.Fatalf("duplicate id %s", it.ID)
		}
		out[it.ID] = it
	}
	for i := 1; i < len(items); i++ {
		if contract.WorkRank(items[i-1].State) > contract.WorkRank(items[i].State) {
			t.Fatalf("not sorted by state: %s before %s", items[i-1].ID, items[i].ID)
		}
	}
	return out
}

func TestEveryKind(t *testing.T) {
	got := map[string]bool{}
	for _, it := range feed(t) {
		got[it.Kind] = true
	}
	for _, k := range contract.WorkKinds {
		if !got[k] {
			t.Errorf("no %s item in the feed", k)
		}
	}
}

func TestItems(t *testing.T) {
	items := feed(t)
	cases := []struct {
		id, project, state, why, mission string
		wait                             int64 // -1: no wait
	}{
		// live session waiting on a prompt, in a hub worktree: needs, project by cwd
		{"session:101", "cr-0w", "needs", "asks Bash", "", 90},
		// session in no registry path: its own project when known
		{"session:102", "nest-app", "working", "", "", -1},
		// session in no registry path with an unknown project: largest share
		{"session:103", "platform-api", "working", "", "", -1},
		// finished runs: failed and done
		{"run:r-fail", "cr-0w", "failed", "run failed", "", -1},
		{"run:r-done", "cr-0w", "done", "run done", "", -1},
		// parked on a usage limit that resets later
		{"parked:conv-parked", "platform-api", "sleeping", "usage limit", "", -1},
		// review asked of the owner
		{"mr:https://forge/lambda/230", "platform-api", "needs", "review asked", "", 3600},
		// a review the owner ended on this head, and one they approved: the author moves next
		{"mr:https://forge/lambda/232", "platform-api", "queued", "waiting on author", "", -1},
		{"mr:https://forge/lambda/233", "platform-api", "queued", "approved", "", -1},
		// the author pushed after the owner's review: back to the owner, said so
		{"mr:https://forge/lambda/234", "platform-api", "needs", "author pushed since your review", "", 1800},
		// own MR with a red pipeline and open threads: failed wins (item_382), linked to its mission by branch
		{"mr:https://forge/lambda/231", "platform-api", "failed", "pipeline failed", "20261113-build-x", -1},
		// own MR waiting on review
		{"mr:https://forge/cr-0w/5", "cr-0w", "queued", "waiting on review", "", -1},
		// mission waiting on an inbox answer
		{"mission:20261113-ask", "cr-0w", "needs", "choice", "20261113-ask", 1800},
		// mission running
		{"mission:20261113-build-x", "platform-api", "working", "", "20261113-build-x", -1},
		// queued after a usage limit
		{"mission:20261113-limit", "cr-0w", "sleeping", "", "20261113-limit", -1},
	}
	for _, c := range cases {
		it, ok := items[c.id]
		if !ok {
			t.Errorf("%s: missing", c.id)
			continue
		}
		wait := int64(-1)
		if it.WaitS != nil {
			wait = *it.WaitS
		}
		if it.Project != c.project || it.State != c.state || it.Why != c.why || it.Mission != c.mission || wait != c.wait {
			t.Errorf("%s: got project=%s state=%s why=%q mission=%s wait=%d, want %s %s %q %s %d",
				c.id, it.Project, it.State, it.Why, it.Mission, wait, c.project, c.state, c.why, c.mission, c.wait)
		}
	}
	if it := items["parked:conv-parked"]; it.ResetsAt != "2026-11-13T14:00:00Z" {
		t.Errorf("parked resets_at = %q", it.ResetsAt)
	}
	for _, gone := range []string{
		"parked:conv-reset", // its limit already reset
		"parked:conv-live",  // resumed: a live session holds it
		"mission:20261101-old",
	} {
		if _, ok := items[gone]; ok {
			t.Errorf("%s should not be in the feed", gone)
		}
	}
}

func TestProjectOfCwd(t *testing.T) {
	reg := []Project{
		{Name: "cr-0w", Path: "/p/cr-0w"},
		{Name: "nest", Path: "/p/cr-0w/tools/nest/"},
		{Name: "lambda", Path: "/p/lambda"},
	}
	for cwd, want := range map[string]string{
		"/p/cr-0w":                "cr-0w",
		"/p/cr-0w/bin":            "cr-0w",
		"/p/cr-0w/tools/nest/src": "nest", // longest path wins
		"/p/cr-0w.wt/nest-scope":  "cr-0w",
		"/p/lambda.wt":            "lambda",
		"/p/lambda-old":           "",
		"/p/cr-0w.wtx/a":          "",
		"":                        "",
	} {
		if got := ProjectOfCwd(cwd, reg); got != want {
			t.Errorf("ProjectOfCwd(%q) = %q, want %q", cwd, got, want)
		}
	}
}

// An idle session with an open crow ask waits on the owner: needs, not idle. The ask names the
// cdx launcher, two processes above the session's pid.
func TestAskingSessionNeeds(t *testing.T) {
	agent := func(pid int, state string) map[string]any {
		return map[string]any{"kind": "session", "pid": float64(pid), "state": state, "title": "s", "project": "cr-0w"}
	}
	parents := map[int]int{500: 400, 400: 300, 600: 1}
	in := Input{
		Dispatch: map[string]any{"agents": []any{agent(500, "idle"), agent(600, "idle")}},
		Asking:   map[int]string{300: "Doc comments"},
		Parent:   func(p int) int { return parents[p] },
		Now:      now,
	}
	got := map[string]contract.WorkItem{}
	for _, it := range Build(in) {
		got[it.ID] = it
	}
	if a := got["session:500"]; a.State != "needs" || a.Why != "asks you in the Inbox: Doc comments" {
		t.Errorf("asking session: %s %q", a.State, a.Why)
	}
	if b := got["session:600"]; b.State != "idle" {
		t.Errorf("idle session without an ask: %s", b.State)
	}
}

// A session at rest while its own agent runs (item_507): working with its reason, never filed done
// after 4h; an open ask still needs the owner.
func TestSessionWaitingOnItsOwnAgent(t *testing.T) {
	agent := func(pid int) map[string]any {
		return map[string]any{"kind": "session", "pid": float64(pid), "state": "working", "title": "s", "project": "cr-0w",
			"state_reason": "waiting on its own agent", "last_activity_s": float64(5 * 3600)}
	}
	got := map[string]contract.WorkItem{}
	for _, it := range Build(Input{
		Dispatch: map[string]any{"agents": []any{agent(500), agent(600)}},
		Asking:   map[int]string{600: "Doc comments"},
		Parent:   func(int) int { return 1 },
		Now:      now,
	}) {
		got[it.ID] = it
	}
	if a := got["session:500"]; a.State != "working" || a.Why != "waiting on its own agent" {
		t.Errorf("session with an open agent: %s %q", a.State, a.Why)
	}
	if b := got["session:600"]; b.State != "needs" {
		t.Errorf("asking session with an open agent: %s", b.State)
	}
}

// TestRunOpenQuestion (item_457): a live run whose last stored signal is an open question needs
// the owner on Desk; a closed question or a warning leaves it working.
func TestRunOpenQuestion(t *testing.T) {
	run := func(id string) map[string]any {
		return map[string]any{"kind": "run", "run_id": id, "state": "working", "label": id, "project": "cr-0w"}
	}
	at := now.Add(-10 * time.Minute).Format(time.RFC3339)
	in := Input{Dispatch: map[string]any{"agents": []any{run("q1"), run("q2"), run("q3")}}, Now: now,
		Signals: map[string][]contract.RunSignal{
			"q1": {{Run: "q1", Level: "question", Text: "Keep the\n old flag?", At: at, Open: true}},
			"q2": {{Run: "q2", Level: "question", Text: "answered", At: at, Open: false}},
			"q3": {{Run: "q3", Level: "question", Text: "old", At: at, Open: true}, {Run: "q3", Level: "warning", Text: "slow", At: at, Open: true}},
		}}
	got := map[string]contract.WorkItem{}
	for _, it := range Build(in) {
		got[it.ID] = it
	}
	if q := got["run:q1"]; q.State != "needs" || q.Why != "question: Keep the old flag?" || q.WaitS == nil || *q.WaitS != 600 {
		t.Errorf("open question: %+v", q)
	}
	if got["run:q2"].State != "working" || got["run:q3"].State != "working" {
		t.Errorf("closed or warning: %+v %+v", got["run:q2"], got["run:q3"])
	}
}

// A run crow-runs flags as stalled needs the owner and says why; a slow one keeps moving; an
// active run shows its last signal; a stuck finished run names its reason (item_336).
func TestRunStallAndSignal(t *testing.T) {
	run := func(id string, extra map[string]any) map[string]any {
		r := map[string]any{"kind": "run", "run_id": id, "state": "working", "label": id, "project": "cr-0w"}
		for k, v := range extra {
			r[k] = v
		}
		return r
	}
	in := Input{Dispatch: map[string]any{
		"agents": []any{
			run("r1", map[string]any{"stalled": true, "stall_reason": "no_activity"}),
			run("r2", map[string]any{"stalled": false, "stall_reason": "duration_exceeded"}),
			run("r3", map[string]any{"stalled": false, "signals": []any{map[string]any{"level": "question", "text": "keep flag?", "at": "2026-12-09T11:44:52.59Z"}}}),
		},
		"finished": []any{map[string]any{"run_id": "r4", "status": "stuck", "stall_reason": "transcript_idle", "project": "cr-0w"}},
	}, Now: now}
	got := map[string]contract.WorkItem{}
	for _, it := range Build(in) {
		got[it.ID] = it
	}
	want := map[string][2]string{
		"run:r1": {"needs", "stalled: no activity for 20 min"},
		"run:r2": {"working", "slow: past 3x the usual time"},
		"run:r3": {"working", "question " + time.Date(2026, 12, 9, 11, 44, 0, 0, time.UTC).Local().Format("15:04") + ": keep flag?"},
		"run:r4": {"failed", "run stuck: no transcript write for 20 min"},
	}
	for id, w := range want {
		if g := got[id]; g.State != w[0] || g.Why != w[1] {
			t.Errorf("%s: %s %q, want %s %q", id, g.State, g.Why, w[0], w[1])
		}
	}
}
