package work

import "testing"

// item_383: a red pipeline row names its first failed job; a job allowed to fail is skipped.
func TestMRWhyNamesTheFailedJob(t *testing.T) {
	jobs := []any{
		map[string]any{"name": "build", "state": "passed"},
		map[string]any{"name": "lint", "state": "failed", "allowed": true},
		map[string]any{"name": "test", "state": "failed"},
	}
	if got := pipelineWhy(map[string]any{"jobs": jobs}); got != "pipeline failed: test" {
		t.Fatalf("pipelineWhy = %q", got)
	}
	if got := pipelineWhy(map[string]any{}); got != "pipeline failed" {
		t.Fatalf("pipelineWhy without jobs = %q", got)
	}
	if threadsWhy(1) != "1 thread open" || threadsWhy(3) != "3 threads open" {
		t.Fatalf("threadsWhy = %q, %q", threadsWhy(1), threadsWhy(3))
	}
}
