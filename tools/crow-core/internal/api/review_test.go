package api

import (
	"encoding/json"
	"fmt"
	"os/exec"
	"reflect"
	"strings"
	"testing"
)

// exitErr is a real exit error with code n, wrapped as the script runner wraps it.
func exitErr(t *testing.T, n int, msg string) error {
	t.Helper()
	err := exec.Command("sh", "-c", fmt.Sprintf("exit %d", n)).Run()
	if err == nil {
		t.Fatal("sh exited 0")
	}
	return fmt.Errorf("crow-review-run: %w: %s", err, msg)
}

func TestReviewStart(t *testing.T) {
	s, calls, log := liveServer(t, func(scriptCall) ([]byte, error) {
		return []byte("review 1a2b3c4d started for grp/demo !12\n"), nil
	})
	w := do(t, s, post("/api/reviews/start", `{"repo":"grp/demo","number":12,"mode":"self","branch":"feat/x"}`))
	if w.Code != 200 {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	want := []string{"start", "grp/demo", "12", "--mode", "self", "--branch", "feat/x"}
	if len(*calls) != 1 || (*calls)[0].Name != ReviewScript || !reflect.DeepEqual((*calls)[0].Args, want) {
		t.Fatalf("calls %+v", *calls)
	}
	var ev LiveAction
	if err := json.Unmarshal(w.Body.Bytes(), &ev); err != nil || !ev.OK || ev.Message != "review 1a2b3c4d started for grp/demo !12" {
		t.Errorf("reply %s (%v)", w.Body, err)
	}
	evs := logLines(t, log)
	if len(evs) != 1 || evs[0].Action != "review_start" || evs[0].Target != "grp/demo!12" || evs[0].Surface != Surface {
		t.Errorf("log %+v", evs)
	}
}

func TestReviewStartOnAnAccount(t *testing.T) {
	s, calls, _ := liveServer(t, func(scriptCall) ([]byte, error) { return []byte("started\n"), nil })
	if w := do(t, s, post("/api/reviews/start", `{"repo":"grp/demo","number":12,"account":"spare"}`)); w.Code != 200 {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	want := []string{"start", "grp/demo", "12", "--account", "spare"}
	if len(*calls) != 1 || !reflect.DeepEqual((*calls)[0].Args, want) {
		t.Fatalf("calls %+v", *calls)
	}
	if w := do(t, s, post("/api/reviews/start", `{"repo":"grp/demo","number":12,"account":"locked"}`)); w.Code != 400 {
		t.Errorf("never account: status %d", w.Code)
	}
}

func TestReviewDecide(t *testing.T) {
	s, calls, log := liveServer(t, func(scriptCall) ([]byte, error) { return []byte("f2 edited\n"), nil })
	w := do(t, s, post("/api/reviews/decide", `{"repo":"grp/demo","number":12,"finding":"f2","decision":"edit","note":"-say it shorter"}`))
	want := []string{"decide", "grp/demo", "12", "f2", "edited", "--note=-say it shorter"}
	if w.Code != 200 || len(*calls) != 1 || !reflect.DeepEqual((*calls)[0].Args, want) {
		t.Fatalf("status %d calls %+v", w.Code, *calls)
	}
	if evs := logLines(t, log); len(evs) != 1 || evs[0].Action != "review_decide" || !evs[0].OK {
		t.Errorf("log %+v", evs)
	}
}

// Bad bodies answer 400 and run nothing.
func TestReviewRefusalsRunNothing(t *testing.T) {
	cases := map[string]call{
		"act without hash":    post("/api/reviews/act", `{"repo":"grp/demo","number":12,"id":"post-f1"}`),
		"act with a bad hash": post("/api/reviews/act", `{"repo":"grp/demo","number":12,"id":"post-f1","hash":"$(id)"}`),
		"act without id":      post("/api/reviews/act", `{"repo":"grp/demo","number":12,"hash":"0a1b2c3d4e5f"}`),
		"unknown decision":    post("/api/reviews/decide", `{"repo":"grp/demo","number":12,"finding":"f1","decision":"maybe"}`),
		"finding as a flag":   post("/api/reviews/decide", `{"repo":"grp/demo","number":12,"finding":"--force","decision":"accept"}`),
		"unknown mode":        post("/api/reviews/start", `{"repo":"grp/demo","number":12,"mode":"solo"}`),
		"branch as a flag":    post("/api/reviews/start", `{"repo":"grp/demo","number":12,"branch":"--force"}`),
		"repo without group":  post("/api/reviews/apply", `{"repo":"demo","number":12}`),
		"repo climbing up":    post("/api/reviews/apply", `{"repo":"grp/../x","number":12}`),
		"no number":           post("/api/reviews/actions", `{"repo":"grp/demo"}`),
		"unknown field":       post("/api/reviews/apply", `{"repo":"grp/demo","number":12,"force":true}`),
		"show without number": {path: "/api/reviews?repo=grp/demo"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			s, calls, log := liveServer(t, nil)
			w := do(t, s, c)
			if w.Code != 400 || len(*calls) != 0 || len(logLines(t, log)) != 0 {
				t.Errorf("status %d calls %+v: %s", w.Code, *calls, w.Body)
			}
		})
	}
}

func TestReviewActPassesTheHash(t *testing.T) {
	s, calls, _ := liveServer(t, func(scriptCall) ([]byte, error) { return []byte("posted f1 on a.go:3\n"), nil })
	w := do(t, s, post("/api/reviews/act", `{"repo":"grp/demo","number":12,"id":"post-f1","hash":"0a1b2c3d4e5f"}`))
	want := []string{"act", "grp/demo", "12", "post-f1", "--hash", "0a1b2c3d4e5f"}
	if w.Code != 200 || len(*calls) != 1 || !reflect.DeepEqual((*calls)[0].Args, want) {
		t.Errorf("status %d calls %+v", w.Code, *calls)
	}
}

// A refusal (exit 1) is 409 with the script's text, any other failure 502; both are logged.
func TestReviewErrorPassthrough(t *testing.T) {
	for code, status := range map[int]int{1: 409, 2: 502} {
		msg := "post-f1 changed since it was shown; P shows it again"
		s, _, log := liveServer(t, func(scriptCall) ([]byte, error) { return nil, exitErr(t, code, msg) })
		w := do(t, s, post("/api/reviews/act", `{"repo":"grp/demo","number":12,"id":"post-f1","hash":"0a1b2c3d4e5f"}`))
		var ev LiveAction
		_ = json.Unmarshal(w.Body.Bytes(), &ev)
		if w.Code != status || ev.OK || !strings.Contains(ev.Message, msg) {
			t.Errorf("exit %d: status %d reply %s", code, w.Code, w.Body)
		}
		if evs := logLines(t, log); len(evs) != 1 || evs[0].OK || evs[0].Action != "review_act" {
			t.Errorf("exit %d: log %+v", code, evs)
		}
	}
}

// show merges the forge and local parts; actions and commit answer the script's JSON as is;
// an error is its text with a non-2xx status.
func TestReviewReadsPassJSON(t *testing.T) {
	forge := `{"schema":1,"files":[],"threads":[],"history":[{"at":"2026-12-01T09:00:00Z","kind":"push"},{"at":"2026-12-01T11:00:00Z","kind":"comment"}]}`
	local := `{"schema":1,"findings":[{"id":"f1","state":"pending"}],"review":{"state":"done","mode":"peer"},"apply":null,"findings_file":"",
		"end":{"at":"2026-12-01T10:00:00Z","who":"you","kind":"end"}}`
	s, calls, log := liveServer(t, func(c scriptCall) ([]byte, error) {
		if c.Name == "crow-mrs" && c.Args[len(c.Args)-1] == "--forge" {
			return []byte(forge), nil
		}
		if c.Name == "crow-mrs" {
			return []byte(local), nil
		}
		return []byte(`[{"id":"post-f1","hash":"0a1b2c3d4e5f"}]`), nil
	})
	w := do(t, s, call{path: "/api/reviews?repo=grp/demo&number=12"})
	var got map[string]any
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &got) != nil {
		t.Fatalf("show: status %d %s", w.Code, w.Body)
	}
	kinds := []string{}
	for _, e := range got["history"].([]any) {
		kinds = append(kinds, e.(map[string]any)["kind"].(string))
	}
	if _, has := got["end"]; has || !reflect.DeepEqual(kinds, []string{"push", "end", "comment"}) || len(got["findings"].([]any)) != 1 {
		t.Errorf("show merged %s", w.Body)
	}
	w = do(t, s, post("/api/reviews/actions", `{"repo":"grp/demo","number":12}`))
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"hash":"0a1b2c3d4e5f"`) {
		t.Errorf("actions: status %d %s", w.Code, w.Body)
	}
	w = do(t, s, post("/api/reviews/commit", `{"repo":"grp/demo","number":12}`))
	if w.Code != 200 {
		t.Errorf("commit: status %d %s", w.Code, w.Body)
	}
	want := [][]string{{"show", "grp/demo", "12", "--forge"}, {"show", "grp/demo", "12", "--local"},
		{"actions", "grp/demo", "12"}, {"commit", "grp/demo", "12"}}
	if got := callArgs(*calls); !reflect.DeepEqual(got, want) {
		t.Errorf("calls %+v", got)
	}
	if evs := logLines(t, log); len(evs) != 0 {
		t.Errorf("reads logged %+v", evs)
	}

	s, _, _ = liveServer(t, func(scriptCall) ([]byte, error) {
		return nil, exitErr(t, 1, "grp/demo is not a registered remote")
	})
	w = do(t, s, call{path: "/api/reviews?repo=grp/demo&number=12"})
	var e Error
	if w.Code != 409 || json.Unmarshal(w.Body.Bytes(), &e) != nil || !strings.Contains(e.Error, "not a registered remote") {
		t.Errorf("show error: status %d %s", w.Code, w.Body)
	}
}
