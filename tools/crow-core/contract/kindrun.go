package contract

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"gopkg.in/yaml.v3"
)

// KindRun is the run block of a kind file (item_490): what a run of the kind may use.
// bin/kinds.py reads the same block; tests/fixtures/kind_runs.json pins what both return.
type KindRun struct {
	Tools    []string      `json:"tools"`
	Bash     *[]string     `json:"bash,omitempty"`
	MCP      *[]string     `json:"mcp,omitempty"`
	Network  *string       `json:"network,omitempty"`
	Isolate  *string       `json:"isolate,omitempty"`
	Checkout *string       `json:"checkout,omitempty"`
	CallCap  *int          `json:"call_cap,omitempty"`
	Preamble *KindPreamble `json:"preamble,omitempty"`
}

// KindPreamble is inline text or a file relative to the kind file.
type KindPreamble struct {
	Text *string `json:"text,omitempty"`
	File *string `json:"file,omitempty"`
}

// ResolvedRun is a run block with its groups expanded, defaults applied and the preamble read.
type ResolvedRun struct {
	Tools    []string `json:"tools"`
	Bash     []string `json:"bash"`
	MCP      []string `json:"mcp"`
	Network  string   `json:"network"`
	Isolate  string   `json:"isolate"`
	Checkout string   `json:"checkout"`
	CallCap  *int     `json:"call_cap"`
	Preamble *string  `json:"preamble"`
}

var (
	groupName = regexp.MustCompile(`^[a-z][a-z0-9]*(_[a-z0-9]+)+$`)
	toolName  = regexp.MustCompile(`^[A-Z][A-Za-z]+$`)
	mcpName   = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]*$`)
	runEnums  = []struct {
		field, def string
		allowed    []string
	}{
		{"network", "none", []string{"none", "web"}},
		{"isolate", "none", []string{"rw", "ro", "none"}},
		{"checkout", "own", []string{"own", "shared"}},
	}
)

// webTools reach the web: only a kind with `network: web` may list them (item_492).
var webTools = []string{"WebFetch", "WebSearch"}

// alwaysGroups are added to every kind: any run may raise a signal (item_336).
var alwaysGroups = []string{"signal"}

// KindGroupsFile is the named Bash groups file of an engine checkout.
func KindGroupsFile(engine string) string { return filepath.Join(engine, "share", "kind-groups.yaml") }

// LoadKindGroups reads the named Bash groups with {engine} replaced.
func LoadKindGroups(engine string) (map[string][]string, error) {
	b, err := os.ReadFile(KindGroupsFile(engine))
	if err != nil {
		return nil, err
	}
	return ParseKindGroups(b, engine)
}

// ParseKindGroups reads kind-groups.yaml content with {engine} replaced by engine.
func ParseKindGroups(b []byte, engine string) (map[string][]string, error) {
	var raw map[string][]string
	if err := yaml.Unmarshal(b, &raw); err != nil {
		return nil, fmt.Errorf("kind-groups.yaml: %w", err)
	}
	for k, v := range raw {
		for i, c := range v {
			v[i] = strings.ReplaceAll(c, "{engine}", engine)
		}
		raw[k] = v
	}
	return raw, nil
}

var (
	kindModels  = []string{"opus", "sonnet", "haiku", "fable"}
	kindEfforts = []string{"minimal", "low", "medium", "high", "xhigh"}
)

// checkProfiles refuses a bad value in a profiles block, naming the field.
func checkProfiles(ps *map[string]KindProfile) error {
	if ps == nil {
		return nil
	}
	for name, p := range *ps {
		at := "profiles." + name
		switch {
		case p.Model != nil && !slices.Contains(kindModels, *p.Model):
			return fmt.Errorf("%s.model: want one of %s, got %q", at, strings.Join(kindModels, ", "), *p.Model)
		case p.Effort != nil && !slices.Contains(kindEfforts, *p.Effort):
			return fmt.Errorf("%s.effort: want one of %s, got %q", at, strings.Join(kindEfforts, ", "), *p.Effort)
		case p.BudgetUSD != nil && *p.BudgetUSD <= 0:
			return fmt.Errorf("%s.budget_usd: want a positive number", at)
		case p.TimeMin != nil && *p.TimeMin <= 0:
			return fmt.Errorf("%s.time_min: want a positive integer", at)
		case p.CallCap != nil && *p.CallCap <= 0:
			return fmt.Errorf("%s.call_cap: want a positive integer", at)
		}
	}
	return nil
}

func dedup(xs []string) []string {
	out := []string{}
	for _, x := range xs {
		if !slices.Contains(out, x) {
			out = append(out, x)
		}
	}
	return out
}

// ResolveRun validates a run block and returns it resolved. Errors name the field
// (run.network, run.bash, ...). kindDir is the folder of the kind file, for preamble.file.
func ResolveRun(r *KindRun, kindDir string, groups map[string][]string) (*ResolvedRun, error) {
	if r == nil {
		return nil, fmt.Errorf("run: missing")
	}
	if r.Tools == nil {
		return nil, fmt.Errorf("run.tools: missing")
	}
	for _, t := range r.Tools {
		if !toolName.MatchString(t) {
			return nil, fmt.Errorf("run.tools: %q is not a tool name (Read, Edit, ...)", t)
		}
	}
	out := &ResolvedRun{Tools: dedup(r.Tools), CallCap: r.CallCap}
	var entries []string
	if r.Bash != nil {
		entries = append(entries, *r.Bash...)
	}
	var bash []string
	for _, c := range append(entries, alwaysGroups...) {
		if strings.TrimSpace(c) == "" {
			return nil, fmt.Errorf("run.bash: empty entry")
		}
		g, ok := groups[c]
		switch {
		case ok:
			bash = append(bash, g...)
		case groupName.MatchString(c):
			names := make([]string, 0, len(groups))
			for k := range groups {
				names = append(names, k)
			}
			slices.Sort(names)
			return nil, fmt.Errorf("run.bash: unknown group %s (groups: %s)", c, strings.Join(names, ", "))
		default:
			bash = append(bash, c)
		}
	}
	out.Bash = dedup(bash)
	out.MCP = []string{}
	if r.MCP != nil {
		for _, s := range *r.MCP {
			if !mcpName.MatchString(s) {
				return nil, fmt.Errorf("run.mcp: %q is not an MCP server name", s)
			}
		}
		out.MCP = dedup(*r.MCP)
	}
	vals := map[string]*string{"network": r.Network, "isolate": r.Isolate, "checkout": r.Checkout}
	for _, e := range runEnums {
		v := e.def
		if p := vals[e.field]; p != nil {
			v = *p
		}
		if !slices.Contains(e.allowed, v) {
			return nil, fmt.Errorf("run.%s: want one of %s, got %q", e.field, strings.Join(e.allowed, ", "), v)
		}
		switch e.field {
		case "network":
			out.Network = v
		case "isolate":
			out.Isolate = v
		case "checkout":
			out.Checkout = v
		}
	}
	if out.Network == "web" && len(out.MCP) > 0 {
		return nil, fmt.Errorf("run.mcp: a kind with network: web takes no MCP server")
	}
	if out.Network != "web" {
		for _, t := range out.Tools {
			if slices.Contains(webTools, t) {
				return nil, fmt.Errorf("run.tools: %s needs network: web", t)
			}
		}
	}
	if r.CallCap != nil && *r.CallCap < 1 {
		return nil, fmt.Errorf("run.call_cap: want a positive integer, got %d", *r.CallCap)
	}
	if p := r.Preamble; p != nil {
		switch {
		case (p.Text == nil) == (p.File == nil):
			return nil, fmt.Errorf("run.preamble: want {text: ...} or {file: ...}")
		case p.Text != nil:
			if strings.TrimSpace(*p.Text) == "" {
				return nil, fmt.Errorf("run.preamble.text: empty")
			}
			out.Preamble = p.Text
		default:
			b, err := os.ReadFile(filepath.Join(kindDir, *p.File))
			if err != nil {
				return nil, fmt.Errorf("run.preamble.file: cannot read %s", *p.File)
			}
			s := string(b)
			out.Preamble = &s
		}
	}
	return out, nil
}

// CheckKindFile parses a kind file and resolves its run block: the `crow core contract
// check` of a kind file. engine locates share/kind-groups.yaml.
func CheckKindFile(path, engine string) (*Kind, *ResolvedRun, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, nil, err
	}
	k, err := ParseKind(b)
	if err != nil {
		return nil, nil, err
	}
	if base := strings.TrimSuffix(filepath.Base(path), ".yaml"); k.Name != base {
		return nil, nil, fmt.Errorf("name: %q, the file name says %q", k.Name, base)
	}
	groups, err := LoadKindGroups(engine)
	if err != nil {
		return nil, nil, err
	}
	r, err := ResolveRun(k.Run, filepath.Dir(path), groups)
	if err != nil {
		return nil, nil, err
	}
	return k, r, nil
}
