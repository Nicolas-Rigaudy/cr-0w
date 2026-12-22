package api

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"crow-core/internal/testfix"
)

var csrf = map[string]string{CSRFHeader: "1", "Origin": "https://core.example"}

// actionServer is newServer plus a registry, a waiting and a running mission, and a
// StopRun that records the runs it stops.
func actionServer(t *testing.T) (*Server, string, *[]string) {
	t.Helper()
	s, root := newServer(t)
	testfix.Live(t, root)
	testfix.Queued(t, root)
	var stopped []string
	s.o.Env.Projects = testfix.Registry(t)
	s.o.Env.KindDirs = []string{testfix.KindsDir}
	s.o.Env.StopRun = func(run string) error { stopped = append(stopped, run); return nil }
	return s, root, &stopped
}

func request(t *testing.T, name string) string {
	return string(testfix.Read(t, filepath.Join(Fixtures, "requests", name+".json")))
}

func post(path, body string) call {
	return call{method: http.MethodPost, path: path, header: csrf, body: body}
}

// TestActionFixtures checks each action reply against its fixture, one fresh server per
// case. Requests come from fixtures/api/requests.
func TestActionFixtures(t *testing.T) {
	cases := map[string]struct {
		c    call
		code int
	}{
		"action-dispatch":         {post("/api/missions", request(t, "dispatch")), 201},
		"action-answer":           {post("/api/missions/"+testfix.Waiting+"/answer", request(t, "answer")), 200},
		"action-stop":             {post("/api/missions/"+testfix.Running+"/stop", ""), 200},
		"action-cancel":           {post("/api/missions/"+testfix.Waiting+"/cancel", request(t, "cancel")), 200},
		"action-hide":             {post("/api/inbox/20261109-research-android-push-options/v1/hide", ""), 200},
		"error-answer-stale":      {post("/api/missions/"+testfix.Waiting+"/answer", request(t, "answer-stale")), 409},
		"error-answer-bad-body":   {post("/api/missions/"+testfix.Waiting+"/answer", `{"verb":"answer","version":1,"files":[]}`), 400},
		"error-stop-not-running":  {post("/api/missions/"+testfix.Waiting+"/stop", ""), 409},
		"error-cancel-prefix":     {post("/api/missions/20261110-research-run/cancel", ""), 404},
		"error-hide-unknown":      {post("/api/inbox/20261109-build-nothing/v1/hide", ""), 404},
		"error-dispatch-bad-kind": {post("/api/missions", `{"kind":"nope","project":"demo","goal":"g","end_state":"e"}`), 400},
		"action-move":             {post("/api/missions/"+testfix.QueuedSecond+"/move", request(t, "move")), 200},
		"action-start":            {post("/api/missions/"+testfix.QueuedSecond+"/start", ""), 200},
		"error-move-not-queued":   {post("/api/missions/"+testfix.Waiting+"/move", request(t, "move")), 409},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			s, _, _ := actionServer(t)
			w := do(t, s, tc.c)
			if w.Code != tc.code {
				t.Errorf("%s: status %d, want %d: %s", tc.c.path, w.Code, tc.code, w.Body)
			}
			got := indent(t, w.Body.Bytes())
			p := filepath.Join(Fixtures, name+".json")
			if *update {
				writeFile(t, p, got)
				return
			}
			if want := testfix.Read(t, p); !bytes.Equal(got, want) {
				t.Errorf("%s: reply differs from %s (go test -update to rewrite)\n%s", tc.c.path, p, got)
			}
		})
	}
}

func eventTypes(t *testing.T, root, id string) []string {
	t.Helper()
	var out []string
	for _, l := range strings.Split(strings.TrimSpace(string(testfix.Read(t, filepath.Join(root, id, "events.jsonl")))), "\n") {
		i := strings.Index(l, `"type":"`) + len(`"type":"`)
		out = append(out, l[i:i+strings.IndexByte(l[i:], '"')])
	}
	return out
}

// AC1: an answer from the phone moves the mission out of waiting and writes the text.
func TestAnswerLeavesWaiting(t *testing.T) {
	s, root, _ := actionServer(t)
	if w := do(t, s, post("/api/missions/"+testfix.Waiting+"/answer", `{"text":"skip it","version":1}`)); w.Code != 200 {
		t.Fatalf("answer: %d %s", w.Code, w.Body)
	}
	m, err := s.o.Env.Show(testfix.Waiting)
	if err != nil || m.State == "waiting" {
		t.Errorf("state = %s, %v", m.State, err)
	}
	b, err := os.ReadFile(filepath.Join(root, testfix.Waiting, "answers.v1.md"))
	if err != nil || !strings.Contains(string(b), "skip it") || !strings.Contains(string(b), "surface: nest") {
		t.Errorf("answers.v1.md = %q, %v", b, err)
	}
	// The store sections already show the move.
	w := do(t, s, call{path: "/api/state/inbox"})
	if strings.Contains(w.Body.String(), testfix.Waiting) {
		t.Errorf("inbox still lists the answered row: %s", w.Body)
	}
}

// item_423: words reach answers.v1.md ahead of the text.
func TestAnswerTakesWords(t *testing.T) {
	s, root, _ := actionServer(t)
	if w := do(t, s, post("/api/missions/"+testfix.Waiting+"/answer", `{"words":["url"],"text":"keep it","version":1}`)); w.Code != 200 {
		t.Fatalf("answer: %d %s", w.Code, w.Body)
	}
	b, err := os.ReadFile(filepath.Join(root, testfix.Waiting, "answers.v1.md"))
	if err != nil || !strings.Contains(string(b), "q1: url keep it") {
		t.Errorf("answers.v1.md = %q, %v", b, err)
	}
}

// AC2 and AC3: a stale version gets 409, a POST without X-Crow gets 403; neither writes.
func TestRefusedActionsWriteNothing(t *testing.T) {
	s, root, stopped := actionServer(t)
	log := filepath.Join(root, testfix.Waiting, "events.jsonl")
	before := testfix.Read(t, log)
	for _, c := range []struct {
		c    call
		code int
	}{
		{post("/api/missions/"+testfix.Waiting+"/answer", `{"text":"skip it","version":2}`), 409},
		{call{method: "POST", path: "/api/missions/" + testfix.Waiting + "/answer", body: `{"text":"skip it","version":1}`}, 403},
		{call{method: "POST", path: "/api/missions/" + testfix.Waiting + "/cancel", header: map[string]string{CSRFHeader: "1", "Origin": "https://evil.example"}}, 403},
		{call{method: "POST", path: "/api/missions/" + testfix.Running + "/stop"}, 403},
		{post("/api/missions/"+testfix.Waiting+"/answer", `{"text":"skip it"}`), 400},
	} {
		if w := do(t, s, c.c); w.Code != c.code {
			t.Errorf("%s %s: %d, want %d", c.c.path, c.c.body, w.Code, c.code)
		}
	}
	if !bytes.Equal(testfix.Read(t, log), before) || len(*stopped) != 0 {
		t.Errorf("a refused action wrote: stopped %v", *stopped)
	}
	if _, err := os.Stat(filepath.Join(root, testfix.Waiting, "answers.v1.md")); err == nil {
		t.Error("a refused answer wrote answers.v1.md")
	}
}

// Stop stops the live run and records it; cancel and hide record their action first.
func TestActionEvents(t *testing.T) {
	s, root, stopped := actionServer(t)
	for _, c := range []call{
		post("/api/missions/"+testfix.Running+"/stop", ""),
		post("/api/missions/"+testfix.Waiting+"/cancel", `{"reason":"changed my mind"}`),
		post("/api/inbox/20261109-research-android-push-options/v1/hide", "{}"),
	} {
		if w := do(t, s, c); w.Code != 200 {
			t.Fatalf("%s: %d %s", c.path, w.Code, w.Body)
		}
	}
	if !slices.Equal(*stopped, []string{testfix.LiveRun}) {
		t.Errorf("stopped = %v", *stopped)
	}
	for id, tail := range map[string]string{
		testfix.Running:                          "run_start,action",
		testfix.Waiting:                          "state,action,state",
		"20261109-research-android-push-options": "state,action",
	} {
		if got := strings.Join(eventTypes(t, root, id), ","); !strings.HasSuffix(got, tail) {
			t.Errorf("%s events = %s, want ...%s", id, got, tail)
		}
	}
	// Hidden rows leave the open inbox.
	if w := do(t, s, call{path: "/api/state/inbox"}); strings.Contains(w.Body.String(), "android-push-options/v1") {
		t.Errorf("hidden row still open: %s", w.Body)
	}
}

// item_279: cancel on a running mission stops its live run and ends the mission.
func TestCancelRunningStopsItsRun(t *testing.T) {
	s, root, stopped := actionServer(t)
	if w := do(t, s, post("/api/missions/"+testfix.Running+"/cancel", "")); w.Code != 200 {
		t.Fatalf("cancel: %d %s", w.Code, w.Body)
	}
	if !slices.Equal(*stopped, []string{testfix.LiveRun}) {
		t.Errorf("stopped = %v", *stopped)
	}
	m, err := s.o.Env.Show(testfix.Running)
	if err != nil || m.State != "cancelled" {
		t.Errorf("state = %s, %v", m.State, err)
	}
	if got := strings.Join(eventTypes(t, root, testfix.Running), ","); !strings.HasSuffix(got, "action,state") {
		t.Errorf("events = %s", got)
	}
	// A cancelled mission refuses a second cancel and a stop.
	for _, p := range []string{"/cancel", "/stop"} {
		if w := do(t, s, post("/api/missions/"+testfix.Running+p, "")); w.Code != 409 {
			t.Errorf("%s after cancel: %d %s", p, w.Code, w.Body)
		}
	}
}

// item_279: a failed run kill still cancels the mission and the reply carries the warning.
func TestCancelReturnsKillWarning(t *testing.T) {
	s, _, _ := actionServer(t)
	s.o.Env.StopRun = func(run string) error { return errors.New("kill: no such process") }
	w := do(t, s, post("/api/missions/"+testfix.Running+"/cancel", ""))
	if w.Code != 200 {
		t.Fatalf("cancel: %d %s", w.Code, w.Body)
	}
	var rep CancelReply
	if err := json.Unmarshal(w.Body.Bytes(), &rep); err != nil {
		t.Fatal(err)
	}
	want := "run " + testfix.LiveRun + ": kill: no such process"
	if rep.ID != testfix.Running || rep.State != "cancelled" || !slices.Equal(rep.Warnings, []string{want}) {
		t.Errorf("reply = %s %s %q, want cancelled with %q", rep.ID, rep.State, rep.Warnings, want)
	}
	// A clean kill sends no warnings key.
	s, _, _ = actionServer(t)
	if w := do(t, s, post("/api/missions/"+testfix.Running+"/cancel", "")); strings.Contains(w.Body.String(), "warnings") {
		t.Errorf("clean cancel has warnings: %s", w.Body)
	}
}

// item_272: up, down, a place and next reorder the queue; a bad body is refused.
func TestQueueRoutes(t *testing.T) {
	s, _, _ := actionServer(t)
	first, second := testfix.QueuedFirst, testfix.QueuedSecond
	order := func() string {
		q, err := s.o.Env.Queue()
		if err != nil {
			t.Fatal(err)
		}
		var ids []string
		for _, m := range q {
			ids = append(ids, m.ID)
		}
		return strings.Join(ids, " ")
	}
	steps := []struct {
		path, body string
		code       int
		want       string
	}{
		{"/api/missions/" + second + "/move", `{"dir":"up"}`, 200, second + " " + first},
		{"/api/missions/" + second + "/move", `{"dir":"down"}`, 200, first + " " + second},
		{"/api/missions/" + second + "/next", "", 200, second + " " + first},
		{"/api/missions/" + second + "/move", `{"to":2}`, 200, first + " " + second},
		{"/api/missions/" + second + "/move", `{"dir":"left"}`, 400, first + " " + second},
		{"/api/missions/" + second + "/move", `{"dir":"up","to":1}`, 400, first + " " + second},
		{"/api/missions/" + second + "/move", `{}`, 400, first + " " + second},
		{"/api/missions/20261110-research-queued-firs/next", "", 404, first + " " + second},
	}
	for _, st := range steps {
		if w := do(t, s, post(st.path, st.body)); w.Code != st.code {
			t.Fatalf("%s %s: %d %s", st.path, st.body, w.Code, w.Body)
		}
		if got := order(); got != st.want {
			t.Fatalf("%s %s: order %s", st.path, st.body, got)
		}
	}
	// The ops queue lists missions in the same order.
	w := do(t, s, call{path: "/api/state/ops"})
	if i, j := strings.Index(w.Body.String(), first), strings.Index(w.Body.String(), second); i < 0 || j < i {
		t.Errorf("ops queue order: %s", w.Body)
	}
}

// item_486: Continue requeues a mission paused by its budget on twice that budget and runs a
// tick at once; any other mission refuses.
func TestContinueMissionRaisesTheBudgetOnce(t *testing.T) {
	s, root, _ := actionServer(t)
	kicks := 0
	s.SetKick(func() { kicks++ })
	id := "20261218-research-queue-flow"
	b, err := os.ReadFile("../mission/testdata/budget-end/events.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	head := `{"actor":"core","mission":"` + id + `","ts":"2026-12-18T11:40:00+01:00",`
	b = append(b, head+`"type":"run_end","data":{"run":"a505994262e54831b611b9bc7244339c","cause":"budget"}}`+"\n"+
		head+`"type":"state","data":{"from":"running","to":"waiting"}}`+"\n"...)
	if err := os.MkdirAll(filepath.Join(root, id), 0o700); err != nil {
		t.Fatal(err)
	}
	writeFile(t, filepath.Join(root, id, "events.jsonl"), b)
	path := "/api/missions/" + id + "/continue"
	if w := do(t, s, post(path, "")); w.Code != 200 || kicks != 1 {
		t.Fatalf("continue: %d %s, kicks %d", w.Code, w.Body, kicks)
	}
	if m, err := s.o.Env.Show(id); err != nil || m.State != "queued" || m.RunBudget() != 10 {
		t.Errorf("mission = %+v, %v", m, err)
	}
	for _, p := range []string{path, "/api/missions/" + testfix.Waiting + "/continue"} {
		if w := do(t, s, post(p, "")); w.Code != 409 || kicks != 1 {
			t.Errorf("%s: %d, kicks %d", p, w.Code, kicks)
		}
	}
}

// AC3: start now marks the mission over cap and runs a tick at once.
func TestStartNowKicksATick(t *testing.T) {
	s, _, _ := actionServer(t)
	kicks := 0
	s.SetKick(func() { kicks++ })
	if w := do(t, s, post("/api/missions/"+testfix.QueuedSecond+"/start", "")); w.Code != 200 || kicks != 1 {
		t.Fatalf("start: %d %s, kicks %d", w.Code, w.Body, kicks)
	}
	if w := do(t, s, post("/api/missions/"+testfix.Running+"/start", "")); w.Code != 409 || kicks != 1 {
		t.Errorf("start running: %d, kicks %d", w.Code, kicks)
	}
	m, err := s.o.Env.Show(testfix.QueuedSecond)
	if err != nil || !m.OverCap || m.Position == nil || *m.Position != 1 {
		t.Errorf("mission = %+v, %v", m, err)
	}
}

// item_461 AC3: a reply reaches a done mission that asked a question and queues it; a
// mission with an open row refuses it.
func TestReplyReachesDoneMission(t *testing.T) {
	{
		s, _, _ := actionServer(t)
		if w := do(t, s, post("/api/missions/"+testfix.Waiting+"/reply", `{"text":"keep it"}`)); w.Code != 409 {
			t.Errorf("reply with an open row: %d %s", w.Code, w.Body)
		}
	}
	s, root, _ := actionServer(t)
	// Rewrite the waiting mission as done: its run ended and its questions stay asked.
	log := filepath.Join(root, testfix.Waiting, "events.jsonl")
	var keep []string
	for _, l := range strings.Split(strings.TrimSpace(string(testfix.Read(t, log))), "\n") {
		if strings.Contains(l, `"type":"state"`) && strings.Contains(l, `"to":"waiting"`) {
			l = strings.Replace(l, `"to":"waiting"`, `"to":"done"`, 1)
		}
		keep = append(keep, l)
	}
	writeFile(t, log, []byte(strings.Join(keep, "\n")+"\n"))
	w := do(t, s, post("/api/missions/"+testfix.Waiting+"/reply", `{"text":"keep it","version":1}`))
	if w.Code != 200 {
		t.Fatalf("reply: %d %s", w.Code, w.Body)
	}
	if m, err := s.o.Env.Show(testfix.Waiting); err != nil || m.State != "queued" {
		t.Errorf("state = %s, %v", m.State, err)
	}
	b, err := os.ReadFile(filepath.Join(root, testfix.Waiting, "answers.v1.md"))
	if err != nil || !strings.Contains(string(b), "keep it") || !strings.Contains(string(b), "surface: nest") {
		t.Errorf("answers.v1.md = %q, %v", b, err)
	}
}

func TestSteerRoute(t *testing.T) {
	s, root, _ := actionServer(t)
	path := "/api/missions/" + testfix.Running + "/steer"
	if w := do(t, s, post(path, `{"text":"skip the paid ones"}`)); w.Code != 200 || !strings.Contains(w.Body.String(), `"unread":1`) {
		t.Fatalf("steer: %d %s", w.Code, w.Body)
	}
	if ts := eventTypes(t, root, testfix.Running); ts[len(ts)-1] != "steer" {
		t.Errorf("events = %v", ts)
	}
	if w := do(t, s, post(path, `{"text":" "}`)); w.Code != 400 {
		t.Errorf("empty note: %d", w.Code)
	}
	if w := do(t, s, post("/api/missions/20260101-research-none/steer", `{"text":"x"}`)); w.Code != 404 {
		t.Errorf("unknown mission: %d", w.Code)
	}
}
