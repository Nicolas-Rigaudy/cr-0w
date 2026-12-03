package mission

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

// docRow ends a research run on report.v1.md that lists outbox artifacts, one of them a
// link out of the outbox and one a ".." path, and returns its inbox row id.
func docRow(t *testing.T) (Env, string, string) {
	t.Helper()
	env, root := newEnv(t)
	id, r := startOne(t, env)
	writeFile(t, filepath.Join(root, id, "outbox", "plan.pdf"), 10)
	secret := filepath.Join(t.TempDir(), "secret.md")
	writeFile(t, secret, 10)
	if err := os.Symlink(secret, filepath.Join(root, id, "outbox", "out.md")); err != nil {
		t.Fatal(err)
	}
	md := fmt.Sprintf("# Report\n\n```crow\ncontract: 1\nmission: %s\nkind: research\nphase: report\nversion: 1\n"+
		"summary: one provider\nconfidence: 80\nverdict: ready\nartifacts:\n"+
		"  - path: outbox/plan.pdf\n  - path: outbox/out.md\n  - path: outbox/../brief.md\n  - path: outbox/gone.md\n```\n", id)
	if err := os.WriteFile(filepath.Join(root, id, "report.v1.md"), []byte(md), 0o600); err != nil {
		t.Fatal(err)
	}
	r.ends["r1"] = ended("done", 0)
	if _, err := env.Tick(r, 2); err != nil {
		t.Fatal(err)
	}
	items, err := env.Inbox(false)
	if err != nil || len(items) != 1 {
		t.Fatalf("inbox = %+v, %v", items, err)
	}
	return env, root, items[0].ID
}

// AC4: the row's file and its outbox artifacts are served; anything else is refused.
func TestDocServesTheRowFilesOnly(t *testing.T) {
	env, root, row := docRow(t)
	for _, c := range []struct {
		p    string
		want error
		file string
	}{
		{"", nil, "report.v1.md"},
		{"report.v1.md", nil, "report.v1.md"},
		{"outbox/plan.pdf", nil, "outbox/plan.pdf"},
		{"outbox/out.md", ErrForbidden, ""},      // listed, but a link out of the outbox
		{"outbox/../brief.md", ErrForbidden, ""}, // listed, but a ".." path
		{"outbox/gone.md", ErrNotFound, ""},
		{"events.jsonl", ErrForbidden, ""}, // in the mission folder, not listed
		{"/etc/passwd", ErrForbidden, ""},
	} {
		got, err := env.Doc(row, c.p)
		if !errors.Is(err, c.want) {
			t.Errorf("%q: err = %v, want %v", c.p, err, c.want)
			continue
		}
		if c.want == nil {
			want, _ := filepath.EvalSymlinks(filepath.Join(root, filepath.Dir(row), c.file))
			if got != want {
				t.Errorf("%q: path = %s, want %s", c.p, got, want)
			}
		}
	}
	if _, err := env.Doc("nope/v9", ""); !errors.Is(err, ErrNotFound) {
		t.Errorf("unknown row: err = %v, want not found", err)
	}
}

// AC4: an ask serves its own copies of the attachments, never another ask's.
func TestDocServesAskAttachments(t *testing.T) {
	env, _ := askEnv(t, nil)
	src := filepath.Join(t.TempDir(), "spec.md")
	writeFile(t, src, 10)
	a, err := env.PostAsk(AskSpec{Title: "Spec", Question: "Ok?", Attachments: []string{src}})
	if err != nil {
		t.Fatal(err)
	}
	b, err := env.PostAsk(AskSpec{Title: "Other", Question: "Ok?", Attachments: []string{src}})
	if err != nil {
		t.Fatal(err)
	}
	got, err := env.Doc(AskPrefix+a.ID, a.Attachments[0])
	if want, _ := filepath.EvalSymlinks(a.Attachments[0]); err != nil || got != want {
		t.Errorf("attachment = %s, %v", got, err)
	}
	if _, err := env.Doc(AskPrefix+a.ID, b.Attachments[0]); !errors.Is(err, ErrForbidden) {
		t.Errorf("other ask's attachment: err = %v, want forbidden", err)
	}
}
