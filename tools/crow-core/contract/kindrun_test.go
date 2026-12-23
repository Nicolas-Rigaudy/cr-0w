package contract

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// TestKindRunsMatchFixture: the Go loader returns what tests/fixtures/kind_runs.json holds for every
// shipped kind; tests/test_kinds.py checks the Python loader against the same file (item_490).
func TestKindRunsMatchFixture(t *testing.T) {
	b, err := os.ReadFile(filepath.Join(repo, "share", "kind-groups.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	groups, err := ParseKindGroups(b, "/ENGINE")
	if err != nil {
		t.Fatal(err)
	}
	fb, err := os.ReadFile(filepath.Join(repo, "tests", "fixtures", "kind_runs.json"))
	if err != nil {
		t.Fatal(err)
	}
	var want map[string]any
	if err := json.Unmarshal(fb, &want); err != nil {
		t.Fatal(err)
	}
	files, _ := filepath.Glob(filepath.Join(repo, "share", "kinds", "*.yaml"))
	if len(files) != len(want) {
		t.Fatalf("%d kind files, fixture has %d kinds", len(files), len(want))
	}
	for _, f := range files {
		kb, _ := os.ReadFile(f)
		k, err := ParseKind(kb)
		if err != nil {
			t.Fatalf("%s: %v", f, err)
		}
		r, err := ResolveRun(k.Run, filepath.Dir(f), groups)
		if err != nil {
			t.Fatalf("%s: %v", f, err)
		}
		rb, _ := json.Marshal(r)
		var got any
		_ = json.Unmarshal(rb, &got)
		if !reflect.DeepEqual(got, want[k.Name]) {
			t.Errorf("%s: Go run differs from the fixture\n got %v\nwant %v", k.Name, got, want[k.Name])
		}
	}
}

// TestCheckKindFileNamesField: a malformed run block fails with the field name.
func TestCheckKindFileNamesField(t *testing.T) {
	src, err := os.ReadFile(filepath.Join(repo, "share", "kinds", "research.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	engine := t.TempDir()
	gb, _ := os.ReadFile(filepath.Join(repo, "share", "kind-groups.yaml"))
	_ = os.MkdirAll(filepath.Join(engine, "share", "kinds"), 0o755)
	_ = os.WriteFile(KindGroupsFile(engine), gb, 0o644)
	cases := map[string][2]string{
		"network":   {"network: web", "network: wifi"},
		"isolate":   {"isolate: ro", "isolate: maybe"},
		"tools":     {"tools: [Read, Grep, Glob, WebSearch, WebFetch, TodoWrite]", "tools: [read]"},
		"mcp":       {"mcp: []", "mcp: [context7]"},
		"bash":      {"bash: [git_read,", "bash: [no_such_group,"},
		"call_cap":  {"network: web", "network: web\n  call_cap: 0"},
		"preamble":  {"preamble: {text:", "preamble: {file: missing.md, text:"},
		"run.tools": {"  tools: [Read, Grep, Glob, WebSearch, WebFetch, TodoWrite]\n", ""},
		"run.tools: WebSearch needs network: web": {"network: web", "network: none"},
	}
	for field, c := range cases {
		s := string(src)
		if !strings.Contains(s, c[0]) {
			t.Fatalf("%s: %q not in research.yaml", field, c[0])
		}
		p := filepath.Join(engine, "share", "kinds", "research.yaml")
		_ = os.WriteFile(p, []byte(strings.Replace(s, c[0], c[1], 1)), 0o644)
		_, _, err := CheckKindFile(p, engine)
		want := field
		if !strings.HasPrefix(want, "run.") {
			want = "run." + field
		}
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: want an error naming %s, got %v", field, want, err)
		}
	}
	_ = os.WriteFile(filepath.Join(engine, "share", "kinds", "research.yaml"), src, 0o644)
	if _, _, err := CheckKindFile(filepath.Join(engine, "share", "kinds", "research.yaml"), engine); err != nil {
		t.Errorf("shipped research.yaml: %v", err)
	}
}
