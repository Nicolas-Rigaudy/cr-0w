package main

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"crow-core/contract"
)

var versionName = regexp.MustCompile(`^(plan|report|mockup)\.v([0-9]+)\.md$`)

// contractCmd is `crow-core contract check <file>` (item_461): a run checks its version
// file or questions.json before it ends. Shapes core fixes on read print as warnings and
// exit 0; a file core cannot read prints the error and exits 1.
func contractCmd(args []string, stdout io.Writer) error {
	if len(args) != 2 || args[0] != "check" {
		return fmt.Errorf("usage: crow-core contract check <plan|report|mockup.vN.md | questions.json | <kind>.yaml>")
	}
	path := args[1]
	name := filepath.Base(path)
	if strings.HasSuffix(name, ".yaml") {
		return checkKind(path, stdout)
	}
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var slips []string
	if strings.HasSuffix(name, ".json") {
		_, slips, err = contract.ParseQuestions(b)
	} else {
		var cb *contract.CrowBlock
		cb, slips, err = contract.ParseCrowBlockWarn(b)
		if err == nil {
			if m := versionName.FindStringSubmatch(name); m != nil {
				if n, _ := strconv.Atoi(m[2]); cb.Version != n {
					err = fmt.Errorf("crow block says version %d, the file name says %d", cb.Version, n)
				} else if cb.Phase != m[1] {
					err = fmt.Errorf("crow block says phase %s, the file name says %s", cb.Phase, m[1])
				}
			}
		}
	}
	for _, s := range slips {
		fmt.Fprintf(stdout, "warning: %s\n", s)
	}
	if err != nil {
		return fmt.Errorf("%s: %w", name, err)
	}
	if len(slips) > 0 {
		fmt.Fprintf(stdout, "%s: readable, %d shape(s) fixed on read; write them in the documented shape\n", name, len(slips))
		return nil
	}
	fmt.Fprintf(stdout, "%s: ok\n", name)
	return nil
}

// checkKind validates a kind file and its run block (item_490): a malformed block fails
// with the field name.
func checkKind(path string, stdout io.Writer) error {
	name := filepath.Base(path)
	_, r, err := contract.CheckKindFile(path, kindEngine(path))
	if err != nil {
		return fmt.Errorf("%s: %w", name, err)
	}
	mcp := strings.Join(r.MCP, ", ")
	if mcp == "" {
		mcp = "none"
	}
	fmt.Fprintf(stdout, "%s: ok (tools %s; %d bash prefixes; mcp %s; network %s)\n",
		name, strings.Join(r.Tools, ", "), len(r.Bash), mcp, r.Network)
	return nil
}

// kindEngine is the engine checkout whose share/kind-groups.yaml resolves the groups:
// the first parent folder of the kind file that holds one, else CROW_ENGINE.
func kindEngine(path string) string {
	abs, _ := filepath.Abs(path)
	for d := filepath.Dir(abs); filepath.Dir(d) != d; d = filepath.Dir(d) {
		if _, err := os.Stat(contract.KindGroupsFile(d)); err == nil {
			return d
		}
	}
	return os.Getenv("CROW_ENGINE")
}
