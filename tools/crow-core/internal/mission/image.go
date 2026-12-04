package mission

// Image resolves an image file a session names in chat, for Nest to show it inline (item_356).
// Only images, and only from folders the owner works in: the vault crow folder, the session
// scratchpads, and the registered repos with their <repo>.wt worktrees. Links are resolved
// before the check, so a symlink out of a root is refused like a plain path out of it.

import (
	"os"
	"path/filepath"
	"slices"
	"strings"

	"gopkg.in/yaml.v3"
)

// ImageTypes maps the served image extensions to their content type.
var ImageTypes = map[string]string{
	".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
	".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml",
}

// ImageRoots lists the folders Image serves from: the notes folder, the scratch folder and
// every registered project path with its worktree folder. Missing ones are left out later.
func (env Env) ImageRoots() []string {
	var roots []string
	if env.NotesDir != "" {
		roots = append(roots, env.NotesDir)
	}
	if env.ScratchDir != "" {
		roots = append(roots, env.ScratchDir)
	}
	var reg struct {
		Projects []struct {
			Path string `yaml:"path"`
		} `yaml:"projects"`
	}
	if b, err := os.ReadFile(env.Projects); err == nil && yaml.Unmarshal(b, &reg) == nil {
		for _, p := range reg.Projects {
			if filepath.IsAbs(p.Path) {
				d := filepath.Clean(p.Path)
				roots = append(roots, d, d+".wt")
			}
		}
	}
	return roots
}

// Image returns the resolved path of the image p. ErrForbidden: p is relative, holds a ".."
// step, is not an image, or resolves outside every root. ErrNotFound: no such file.
func (env Env) Image(p string) (string, error) {
	if !filepath.IsAbs(p) || slices.Contains(strings.Split(filepath.ToSlash(p), "/"), "..") {
		return "", failf(ErrForbidden, "%s is not an absolute path", p)
	}
	if _, ok := ImageTypes[strings.ToLower(filepath.Ext(p))]; !ok {
		return "", failf(ErrForbidden, "%s is not an image", p)
	}
	if _, err := os.Stat(p); err != nil {
		return "", failf(ErrNotFound, "%s is gone", p)
	}
	for _, root := range env.ImageRoots() {
		f, err := within(root, p)
		if err != nil {
			continue
		}
		// The scratch folder also holds tool output: only its scratchpad folders are served.
		if root == env.ScratchDir && !strings.Contains(filepath.ToSlash(f), "/scratchpad/") {
			continue
		}
		if _, ok := ImageTypes[strings.ToLower(filepath.Ext(f))]; !ok {
			continue // a link named .png that points at another kind of file
		}
		return f, nil
	}
	return "", failf(ErrForbidden, "%s is outside the image folders", p)
}
