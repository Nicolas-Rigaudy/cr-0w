package main

import (
	"bytes"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"crow-core/internal/butler"
)

func TestMCPLoop(t *testing.T) {
	sock := testSock(t, "core.sock")
	l, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = append(got, r.Method+" "+r.URL.Path+" "+r.Header.Get("X-Crow"))
		if r.Method == "POST" {
			w.Write([]byte(`{"id":"20261118-build-x","gates":["plan","report"]}`))
			return
		}
		if strings.HasSuffix(r.URL.Path, "/ghost") {
			w.WriteHeader(404)
			w.Write([]byte(`{"error":"no section ghost"}`))
			return
		}
		w.Write([]byte(`{"section":"runs"}`))
	})}
	go srv.Serve(l)
	defer srv.Close()

	in := strings.Join([]string{
		`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26"}}`,
		`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`,
		`{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"brief","arguments":{"section":"runs"}}}`,
		`{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"brief","arguments":{"section":"ghost"}}}`,
		`{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"mission_new","arguments":{"kind":"build","project":"x","goal":"g","end_state":"e"}}}`,
		`{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"push"}}`,
	}, "\n")
	var out bytes.Buffer
	if err := mcpServe(sock, strings.NewReader(in), &out); err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != 6 {
		t.Fatalf("replies %q", lines)
	}
	var r []map[string]any
	for _, l := range lines {
		var m map[string]any
		json.Unmarshal([]byte(l), &m)
		r = append(r, m)
	}
	if r[0]["result"].(map[string]any)["protocolVersion"] != "2025-03-26" {
		t.Fatalf("init %v", r[0])
	}
	if n := len(r[1]["result"].(map[string]any)["tools"].([]any)); n != 13 {
		t.Fatalf("tools %d", n)
	}
	if !strings.Contains(lines[3], `"isError":true`) || !strings.Contains(lines[3], "no section ghost") {
		t.Fatalf("error result %s", lines[3])
	}
	if !strings.Contains(lines[4], `\"inbox\":true`) {
		t.Fatalf("mission_new %s", lines[4])
	}
	if !strings.Contains(lines[5], `"error"`) {
		t.Fatalf("unknown tool %s", lines[5])
	}
	if strings.Join(got, "|") != "GET /api/state/runs 1|GET /api/state/ghost 1|POST /api/missions 1" {
		t.Fatalf("calls %v", got)
	}
}

func TestPermissionPrompt(t *testing.T) {
	sock := testSock(t, "core.sock")
	l, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	var path, body string
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		path, body = r.URL.Path, string(b)
		if strings.Contains(body, "AskUserQuestion") {
			w.Write([]byte(`{"allow":true,"updated_input":{"questions":[],"answers":{"Which?":"A"}}}`))
			return
		}
		if strings.Contains(body, "rm") {
			w.Write([]byte(`{"allow":false,"why":"The owner denied this in Nest."}`))
			return
		}
		w.Write([]byte(`{"allow":true}`))
	})}
	go srv.Serve(l)
	defer srv.Close()
	c := newCoreClient(sock)
	in := func(cmd string) map[string]any {
		return map[string]any{"tool_name": "Bash", "input": map[string]any{"command": cmd}, "tool_use_id": "t1"}
	}
	if got := permissionPrompt(c, "main", in("git push")); got != `{"behavior":"allow","updatedInput":{"command":"git push"}}` {
		t.Fatalf("allow %s", got)
	}
	if path != "/api/butler/main/permission" || !strings.Contains(body, `"tool_name":"Bash"`) {
		t.Fatalf("sent %s %s", path, body)
	}
	if got := permissionPrompt(c, "main", in("rm -rf x")); got != `{"behavior":"deny","message":"The owner denied this in Nest."}` {
		t.Fatalf("deny %s", got)
	}
	ask := map[string]any{"tool_name": "AskUserQuestion", "input": map[string]any{"questions": []any{}}}
	if got := permissionPrompt(c, "main", ask); got != `{"behavior":"allow","updatedInput":{"questions":[],"answers":{"Which?":"A"}}}` {
		t.Fatalf("answers %s", got)
	}
	if got := permissionPrompt(c, "", in("ls")); !strings.Contains(got, `"behavior":"deny"`) {
		t.Fatalf("no conv %s", got)
	}
	if got := permissionPrompt(newCoreClient(testSock(t, "none.sock")), "main", in("ls")); !strings.Contains(got, "could not ask the owner") {
		t.Fatalf("core down %s", got)
	}
}

// item_449: session_new names butler (or the supervisor) as the parent and passes the end state.
func TestSessionNewParent(t *testing.T) {
	sock := testSock(t, "core.sock")
	l, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	var body map[string]any
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body = nil
		json.NewDecoder(r.Body).Decode(&body)
		w.Write([]byte(`{"ok":true,"child":"h-20261215-120000-ab12"}`))
	})}
	go srv.Serve(l)
	defer srv.Close()
	var tool mcpTool
	for _, x := range mcpTools() {
		if x.Name == "session_new" {
			tool = x
		}
	}
	t.Setenv(butler.ConvEnv, "main")
	c := newCoreClient(sock)
	out, err := tool.call(c, map[string]any{"project": "demo", "prompt": "check", "end_state": "green"})
	if err != nil || !strings.Contains(out, `"child":"h-20261215-120000-ab12"`) {
		t.Fatalf("reply %s %v", out, err)
	}
	if body["parent"] != "butler" || body["end_state"] != "green" || body["prompt"] != "check" {
		t.Fatalf("body %v", body)
	}
	t.Setenv(butler.ConvEnv, "supervisor")
	if _, err := tool.call(c, map[string]any{"project": "demo"}); err != nil || body["parent"] != "supervisor" {
		t.Fatalf("supervisor body %v %v", body, err)
	}
	if _, ok := body["end_state"]; ok {
		t.Fatalf("empty end state sent %v", body)
	}
}

// testSock returns a socket path short enough for macOS (104 bytes):
// t.TempDir embeds the test name and overflows it.
func testSock(t *testing.T, name string) string {
	t.Helper()
	dir, err := os.MkdirTemp("", "cc")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.RemoveAll(dir) })
	return filepath.Join(dir, name)
}
