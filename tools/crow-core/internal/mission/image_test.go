package mission

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

// TestImage serves images under the roots and refuses the rest (item_356 AC2).
func TestImage(t *testing.T) {
	base := t.TempDir()
	notes := filepath.Join(base, "vault", "CR-0W")
	scratch := filepath.Join(base, "claude-1000")
	repo := filepath.Join(base, "repo")
	outside := filepath.Join(base, "outside")
	put := func(p string) string {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
		return p
	}
	reg := put(filepath.Join(base, "projects.yaml"))
	os.WriteFile(reg, []byte("projects:\n  - name: repo\n    path: "+repo+"\n  - name: rel\n    path: relative/path\n"), 0o644)
	secret := put(filepath.Join(outside, "secret.png"))
	put(filepath.Join(outside, "notes.txt"))
	link := filepath.Join(notes, "link.png")
	put(filepath.Join(notes, "keep"))
	if err := os.Symlink(secret, link); err != nil {
		t.Fatal(err)
	}
	textLink := filepath.Join(notes, "text.png")
	os.Symlink(filepath.Join(outside, "notes.txt"), textLink)
	env := Env{NotesDir: notes, ScratchDir: scratch, Projects: reg}

	for _, p := range []string{
		put(filepath.Join(notes, "Research", "shot.png")),
		put(filepath.Join(scratch, "s", "42", "scratchpad", "render.JPG")),
		put(filepath.Join(repo, "docs", "board.webp")),
		put(filepath.Join(repo+".wt", "feat", "out.svg")),
	} {
		if got, err := env.Image(p); err != nil || got == "" {
			t.Errorf("%s: %q %v, want served", p, got, err)
		}
	}
	for p, want := range map[string]error{
		secret: ErrForbidden, // outside every root
		filepath.Join(notes, "Research", "..", "..", "..", "outside", "secret.png"): ErrForbidden, // .. escape
		link:     ErrForbidden, // symlink out of the vault
		textLink: ErrForbidden, // stays outside even named .png
		put(filepath.Join(scratch, "tasks", "out.png")):  ErrForbidden, // scratch, not a scratchpad
		put(filepath.Join(notes, "Research", "doc.md")):  ErrForbidden, // not an image
		"Research/shot.png":                              ErrForbidden, // relative
		filepath.Join(notes, "missing.png"):              ErrNotFound,
		filepath.Join(base, "relative", "path", "x.png"): ErrNotFound,
	} {
		if _, err := env.Image(p); !errors.Is(err, want) {
			t.Errorf("%s: %v, want %v", p, err, want)
		}
	}
}
