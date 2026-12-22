package main

// `crow-core mcp` is the butler's only tool server (item_176, req_032): an MCP stdio
// server whose tools call the core API over the trusted unix socket. It holds no outward
// action (push, merge, mail, inbox answers): what needs the owner lands in the inbox.

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"crow-core/internal/butler"
)

const mcpProtocol = "2025-06-18"

// mcpMax caps one tool result so a large section does not flood the butler's context.
const mcpMax = 24 << 10

type mcpTool struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
	call        func(c *coreClient, in map[string]any) (string, error)
}

func obj(required []string, props map[string]any) map[string]any {
	if required == nil {
		required = []string{}
	}
	return map[string]any{"type": "object", "properties": props, "required": required, "additionalProperties": false}
}

func strProp(desc string) map[string]any {
	return map[string]any{"type": "string", "description": desc}
}

var briefSections = []string{"inbox", "missions", "runs", "sessions", "dispatch", "jobs", "today", "mrs", "checks", "projects", "work", "accounts"}

func mcpTools() []mcpTool {
	return []mcpTool{
		{Name: "brief", Description: "Read one section of the live crow state, as Nest shows it. inbox: what waits on the owner; work: the work feed, every session, run, mission and MR with its state and why (failed rows are what turns Nest red); missions and runs: core missions (a linked mission reads its real state in feed_state); sessions: live Claude sessions; dispatch: background runs; today: mail and calendar; mrs and checks: forge state; projects: the registry. Short by default, what needs a look first.",
			InputSchema: obj([]string{"section"}, readArgs(map[string]any{"section": map[string]any{"type": "string", "enum": briefSections}})),
			call: func(c *coreClient, in map[string]any) (string, error) {
				return readSection(c, arg(in, "section"), in)
			}},
		{Name: "usage", Description: "Quota used and left per account (5h and week windows). A limits row with in_policy false (policy never, or not in the account policy) is off limits: its figures are for watching only. Never suggest, offer or pick that account. Short by default: limits and the totals of today, week and month.",
			InputSchema: obj(nil, readArgs(map[string]any{})),
			call:        func(c *coreClient, in map[string]any) (string, error) { return readSection(c, "usage", in) }},
		{Name: "mission_get", Description: "One mission with its runs, gates, inbox rows and last report.",
			InputSchema: obj([]string{"mission_id"}, map[string]any{"mission_id": strProp("mission id, e.g. 20261118-review-api-412")}),
			call: func(c *coreClient, in map[string]any) (string, error) {
				return c.get("/api/missions/" + url.PathEscape(arg(in, "mission_id")))
			}},
		{Name: "mission_new", Description: "Create a core mission when the owner asks for one (review, plan, design, research). It is queued under its kind's gates and the core tick starts it within minutes: a plan or mockup gate waits in the owner's inbox before any work; the reply says so with inbox true. Kinds the tick does not start yet (build, repair, review-fix, write) are refused with the reason: use dispatch_run or session_new for them. Never create one the owner did not ask for.",
			InputSchema: obj([]string{"kind", "project", "goal", "end_state"}, map[string]any{
				"kind": strProp("review, plan, design or research"), "project": strProp("registry project name (see brief projects)"),
				"goal": strProp("one line, the owner's words"), "end_state": strProp("what done looks like"),
				"key":   strProp("short id part, e.g. api-412; optional"),
				"scope": strProp("work, personal or hub: overrides the project's registry scope for the account pick; work for work rituals and skills (weekly, daily, mgmt-weekly, review, review-threads) started in the hub; optional"),
			}),
			call: func(c *coreClient, in map[string]any) (string, error) {
				body := map[string]any{"kind": arg(in, "kind"), "project": arg(in, "project"), "goal": arg(in, "goal"), "end_state": arg(in, "end_state")}
				if k := arg(in, "key"); k != "" {
					body["key"] = k
				}
				if sc := arg(in, "scope"); sc != "" {
					body["scope"] = sc
				}
				out, err := c.post("/api/missions", body)
				if err != nil {
					return "", err
				}
				return markInbox(out), nil
			}},
		{Name: "mission_cancel", Description: "Cancel a mission when the owner asks to stop, drop or cancel it. A running mission has its live run killed first. The tick never restarts a cancelled mission.",
			InputSchema: obj([]string{"mission_id"}, map[string]any{"mission_id": strProp("mission id, e.g. 20261118-review-api-412"), "reason": strProp("the owner's words; optional")}),
			call: func(c *coreClient, in map[string]any) (string, error) {
				body := map[string]any{}
				if r := arg(in, "reason"); r != "" {
					body["reason"] = r
				}
				return c.post("/api/missions/"+url.PathEscape(arg(in, "mission_id"))+"/cancel", body)
			}},
		{Name: "mission_steer", Description: "Leave a note on an unfinished mission when the owner wants to orient it: a new angle, a source to use, something to skip. The run reads it once, while it works or at its next round. It does not answer an inbox question.",
			InputSchema: obj([]string{"mission_id", "text"}, map[string]any{"mission_id": strProp("mission id, e.g. 20261118-review-api-412"), "text": strProp("the owner's words")}),
			call: func(c *coreClient, in map[string]any) (string, error) {
				return c.post("/api/missions/"+url.PathEscape(arg(in, "mission_id"))+"/steer", map[string]any{"text": arg(in, "text")})
			}},
		{Name: "run_stop", Description: "Stop a background run (not a mission run: cancel its mission instead) when the owner asks. Its commits stay on the run branch.",
			InputSchema: obj([]string{"run"}, map[string]any{"run": strProp("run id or prefix, from brief dispatch")}),
			call: func(c *coreClient, in map[string]any) (string, error) {
				return c.post("/api/dispatch/"+url.PathEscape(arg(in, "run"))+"/stop", map[string]any{})
			}},
		{Name: "session_new", Description: "Open a live Claude session in a project, only when the owner asks for a session. It joins children: the reply's child is the id child_send takes.",
			InputSchema: obj([]string{"project"}, map[string]any{"project": strProp("registry project name"), "prompt": strProp("first message; optional"),
				"end_state": strProp("what done looks like; optional"), "scope": strProp("work, personal or hub: overrides the project's registry scope for the account pick; work for work rituals and skills (weekly, daily, mgmt-weekly, review, review-threads) started in the hub; optional")}),
			call: func(c *coreClient, in map[string]any) (string, error) {
				body := map[string]any{"project": arg(in, "project"), "prompt": arg(in, "prompt"), "parent": "butler"}
				if os.Getenv(butler.ConvEnv) == "supervisor" {
					body["parent"] = "supervisor"
				}
				if e := arg(in, "end_state"); e != "" {
					body["end_state"] = e
				}
				if sc := arg(in, "scope"); sc != "" {
					body["scope"] = sc
				}
				return c.post("/api/sessions", body)
			}},
		{Name: "dispatch_run", Description: "Start a background run in a project, only when the owner asks for one. crow picks an allowed account unless you name one. A refusal carries its cause: quote it.",
			InputSchema: obj([]string{"project", "label", "prompt"}, map[string]any{"project": strProp("registry project name"), "label": strProp("short label"), "prompt": strProp("the run's task"), "account": strProp("allowed account to run on; omit to let crow pick"), "scope": strProp("work, personal or hub: overrides the project's registry scope for the account pick; work for work rituals and skills (weekly, daily, mgmt-weekly, review, review-threads) started in the hub; optional")}),
			call: func(c *coreClient, in map[string]any) (string, error) {
				body := map[string]any{"project": arg(in, "project"), "label": arg(in, "label"), "prompt": arg(in, "prompt")}
				if a := arg(in, "account"); a != "" {
					body["account"] = a
				}
				if sc := arg(in, "scope"); sc != "" {
					body["scope"] = sc
				}
				return c.post("/api/dispatch", body)
			}},
		{Name: "children", Description: "The live children of every chat from the shared registry: sessions and runs opened from a terminal, the hub or the supervisor, with project, task, end state, state and last event. The supervisor watches them; read this when the owner asks about them. Short by default: live ones first, then the last finished.",
			InputSchema: obj(nil, readArgs(map[string]any{})),
			call:        func(c *coreClient, in map[string]any) (string, error) { return readSection(c, "children", in) }},
		{Name: "child_send", Description: "Message a live child (id from children) when the owner asks you to. The child reads it as an agent message from butler: it carries no owner approval (push, merge, mail stay with the owner).",
			InputSchema: obj([]string{"id", "text"}, map[string]any{"id": strProp("child id, e.g. h-20261210-101500-ab12"), "text": strProp("the message")}),
			call: func(c *coreClient, in map[string]any) (string, error) {
				return c.post("/api/children/"+url.PathEscape(arg(in, "id"))+"/send", map[string]any{"text": arg(in, "text")})
			}},
		{Name: "supervisor_order", Description: "Hand R4-VN, the supervisor, an order when the owner asks for supervisor work (e.g. 'relaunch run 3e76a299', 'fix that run'). Give the owner's words and the child or run id. Waits for R4-VN's one-line reply: relay it as is. The order carries no owner approval for push, merge, mail, Teams or int/prod.",
			InputSchema: obj([]string{"text"}, map[string]any{"text": strProp("the owner's order, in their words"),
				"target": strProp("child or run id the order is about, if any")}),
			call: func(c *coreClient, in map[string]any) (string, error) {
				if os.Getenv(butler.ConvEnv) == "supervisor" {
					return "", fmt.Errorf("supervisor_order is Butler's tool: you are the supervisor, act directly")
				}
				b, _ := json.Marshal(map[string]any{"text": arg(in, "text"), "target": arg(in, "target")})
				return c.doWith(c.long, "POST", "/api/supervisor/order", b)
			}},
		{Name: "permission_prompt", Description: "Internal: Claude Code calls this for a permission ask; it waits on the owner's tap in Nest. Never call it yourself.",
			InputSchema: obj([]string{"tool_name", "input"}, map[string]any{"tool_name": strProp("tool asked for"),
				"input": map[string]any{"type": "object"}, "tool_use_id": strProp("tool call id")}),
			call: func(c *coreClient, in map[string]any) (string, error) {
				return permissionPrompt(c, os.Getenv(butler.ConvEnv), in), nil
			}},
	}
}

// permissionPrompt asks core and returns the decision Claude Code reads. Anything that
// fails is a deny that says why: an ask never runs without the owner's tap.
func permissionPrompt(c *coreClient, conv string, in map[string]any) string {
	deny := func(why string) string {
		b, _ := json.Marshal(map[string]any{"behavior": "deny", "message": why})
		return string(b)
	}
	if conv == "" {
		return deny("no butler conversation to ask the owner in")
	}
	input, _ := in["input"].(map[string]any)
	if input == nil {
		input = map[string]any{}
	}
	b, _ := json.Marshal(map[string]any{"tool_name": arg(in, "tool_name"), "input": input})
	out, err := c.doWith(c.long, "POST", "/api/butler/"+url.PathEscape(conv)+"/permission", b)
	if err != nil {
		return deny("could not ask the owner: " + err.Error())
	}
	var r struct {
		Allow   bool            `json:"allow"`
		Why     string          `json:"why"`
		Updated json.RawMessage `json:"updated_input"`
	}
	if json.Unmarshal([]byte(out), &r) != nil {
		return deny("core gave no decision")
	}
	if !r.Allow {
		return deny(r.Why)
	}
	// An answered AskUserQuestion runs with the owner's answers (item_474).
	var upd any = input
	if len(r.Updated) > 0 && string(r.Updated) != "null" {
		upd = r.Updated
	}
	a, _ := json.Marshal(map[string]any{"behavior": "allow", "updatedInput": upd})
	return string(a)
}

// markInbox adds "inbox": true to a created mission whose first gate waits on the owner.
func markInbox(out string) string {
	var m map[string]any
	if json.Unmarshal([]byte(out), &m) != nil {
		return out
	}
	gates, _ := m["gates"].([]any)
	for _, g := range gates {
		if g == "plan" || g == "mockup" {
			m["inbox"] = true
		}
	}
	b, _ := json.Marshal(m)
	return string(b)
}

func arg(in map[string]any, k string) string {
	s, _ := in[k].(string)
	return strings.TrimSpace(s)
}

type coreClient struct {
	http *http.Client
	long *http.Client // permission asks wait on the owner
}

func newCoreClient(socket string) *coreClient {
	tr := &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", socket)
	}}
	return &coreClient{http: &http.Client{Timeout: 60 * time.Second, Transport: tr},
		long: &http.Client{Timeout: butler.AskWait + time.Minute, Transport: tr}}
}

func (c *coreClient) get(path string) (string, error) { return c.do("GET", path, nil) }

func (c *coreClient) post(path string, body any) (string, error) {
	b, _ := json.Marshal(body)
	return c.do("POST", path, b)
}

func (c *coreClient) do(method, path string, body []byte) (string, error) {
	return c.doWith(c.http, method, path, body)
}

func (c *coreClient) doWith(h *http.Client, method, path string, body []byte) (string, error) {
	b, err := c.fetch(h, method, path, body)
	if err != nil {
		return "", err
	}
	return cut(b), nil
}

// getAll is get without the cut, for a caller that picks what to keep.
func (c *coreClient) getAll(path string) ([]byte, error) { return c.fetch(c.http, "GET", path, nil) }

func cut(b []byte) string {
	if len(b) > mcpMax {
		return string(b[:mcpMax]) + "\n[cut: result over 24 KB]"
	}
	return string(b)
}

func (c *coreClient) fetch(h *http.Client, method, path string, body []byte) ([]byte, error) {
	req, err := http.NewRequest(method, "http://core"+path, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("X-Crow", "1")
	req.Header.Set("Content-Type", "application/json")
	resp, err := h.Do(req)
	if err != nil {
		return nil, fmt.Errorf("core unreachable: %w", err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if resp.StatusCode >= 300 {
		var e struct{ Error string }
		if json.Unmarshal(b, &e) == nil && e.Error != "" {
			return nil, fmt.Errorf("%s", e.Error)
		}
		return nil, fmt.Errorf("core: %s", resp.Status)
	}
	return b, nil
}

type rpcReq struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

// mcpServe answers JSON-RPC lines on stdin until it closes.
func mcpServe(socket string, stdin io.Reader, stdout io.Writer) error {
	return mcpLoop(newCoreClient(socket), mcpTools(), stdin, stdout)
}

func mcpLoop(c *coreClient, tools []mcpTool, stdin io.Reader, stdout io.Writer) error {
	byName := map[string]mcpTool{}
	for _, t := range tools {
		byName[t.Name] = t
	}
	sc := bufio.NewScanner(stdin)
	sc.Buffer(make([]byte, 64<<10), 8<<20)
	enc := json.NewEncoder(stdout)
	for sc.Scan() {
		var r rpcReq
		if err := json.Unmarshal(sc.Bytes(), &r); err != nil {
			_ = enc.Encode(map[string]any{"jsonrpc": "2.0", "id": nil, "error": map[string]any{"code": -32700, "message": "parse error"}})
			continue
		}
		if len(r.ID) == 0 { // notification
			continue
		}
		res, rerr := mcpHandle(c, byName, tools, r)
		out := map[string]any{"jsonrpc": "2.0", "id": r.ID}
		if rerr != nil {
			out["error"] = rerr
		} else {
			out["result"] = res
		}
		if err := enc.Encode(out); err != nil {
			return err
		}
	}
	return sc.Err()
}

func mcpHandle(c *coreClient, byName map[string]mcpTool, tools []mcpTool, r rpcReq) (any, map[string]any) {
	switch r.Method {
	case "initialize":
		var p struct {
			ProtocolVersion string `json:"protocolVersion"`
		}
		_ = json.Unmarshal(r.Params, &p)
		v := p.ProtocolVersion
		if v == "" {
			v = mcpProtocol
		}
		return map[string]any{"protocolVersion": v, "capabilities": map[string]any{"tools": map[string]any{}},
			"serverInfo": map[string]any{"name": "core", "version": version}}, nil
	case "ping":
		return map[string]any{}, nil
	case "tools/list":
		return map[string]any{"tools": tools}, nil
	case "tools/call":
		var p struct {
			Name      string         `json:"name"`
			Arguments map[string]any `json:"arguments"`
		}
		if err := json.Unmarshal(r.Params, &p); err != nil {
			return nil, map[string]any{"code": -32602, "message": err.Error()}
		}
		t, ok := byName[p.Name]
		if !ok {
			return nil, map[string]any{"code": -32602, "message": "unknown tool " + p.Name}
		}
		text, err := t.call(c, p.Arguments)
		if err != nil {
			return map[string]any{"content": []any{map[string]any{"type": "text", "text": err.Error()}}, "isError": true}, nil
		}
		return map[string]any{"content": []any{map[string]any{"type": "text", "text": text}}}, nil
	}
	return nil, map[string]any{"code": -32601, "message": "no method " + r.Method}
}
