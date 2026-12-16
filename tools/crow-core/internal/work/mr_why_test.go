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

// item_456: a red default-branch pipeline is its own failed row naming the job; a green or running one adds no row.
func TestRedMainPipelineIsARow(t *testing.T) {
	mains := []any{
		map[string]any{"project": "crow", "name": "cr-0w", "branch": "main", "state": "failed", "url": "https://gh/r/3",
			"at": "2026-12-16T02:00:00Z", "jobs": []any{map[string]any{"name": "pytest", "stage": "ci", "state": "failed"}}},
		map[string]any{"project": "svc", "name": "svc", "branch": "main", "state": "passed", "url": "https://gl/p/1"},
		map[string]any{"project": "web", "name": "web", "branch": "main", "state": "running", "url": "https://gl/p/2"},
	}
	got := Build(Input{MRs: map[string]any{"mrs": []any{}, "mains": mains}})
	if len(got) != 1 {
		t.Fatalf("rows = %+v", got)
	}
	it := got[0]
	if it.State != "failed" || it.Why != "main pipeline failed: pytest" || it.Project != "cr-0w" ||
		it.Title != "main pipeline" || it.Source.Section != "pipelines" || it.Source.Ref != "https://gh/r/3" {
		t.Fatalf("row = %+v", it)
	}
}
