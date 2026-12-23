package mission

// Doc resolves the file an inbox row asks the owner to read (item_354): its version file,
// or one of its listed artifacts. A path the row does not list, or one that leads out of
// the row's own folder, is refused.

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// Doc returns the absolute path of p for the inbox row ref; p "" is the row's own file.
// ErrNotFound: no such row, or the file is gone. ErrForbidden: p is not the row's file nor
// one of its artifacts, or it resolves outside the row's folder.
func (env Env) Doc(ref, p string) (string, error) {
	it, err := env.findItem(ref, true)
	if err != nil {
		return "", failf(ErrNotFound, "no inbox item %q", ref)
	}
	if p == "" {
		p = it.File
	}
	if p != it.File && !slices.Contains(it.Artifacts, p) {
		return "", failf(ErrForbidden, "%s is not a file of %s", p, it.ID)
	}
	var root, full string
	switch {
	case it.Source == "ask":
		root = filepath.Join(env.asksDir(), strings.TrimPrefix(it.ID, AskPrefix))
		full = p
		if p == it.File {
			full = filepath.Join(root, p)
		}
	case it.Source == "followup":
		return "", failf(ErrNotFound, "%s has no file", it.ID)
	case it.Source == "afk":
		root, full = env.AfkDir, filepath.Join(env.AfkDir, p)
	case p == it.File:
		root, full = filepath.Join(env.Store.Root(), it.Mission), filepath.Join(env.Store.Root(), it.Mission, p)
	default:
		dir := filepath.Join(env.Store.Root(), it.Mission)
		f, err := outboxFile(dir, p)
		if os.IsNotExist(err) {
			return "", failf(ErrNotFound, "%s is gone", p)
		}
		if err != nil {
			return "", failf(ErrForbidden, "%s: %v", p, err)
		}
		root, full = filepath.Join(dir, "outbox"), f
	}
	if !filepath.IsAbs(full) || strings.Contains(filepath.ToSlash(p), "../") {
		return "", failf(ErrForbidden, "%s leads outside the row", p)
	}
	f, err := within(root, full)
	if err == nil && it.Source == "afk" && afkDoc(filepath.Base(f)) == "" {
		return "", failf(ErrForbidden, "%s is not a Markdown or PDF file", p) // a link named .md can lead to any file
	}
	return f, err
}

// within resolves links in full and checks it is a regular file under root.
func within(root, full string) (string, error) {
	r, err := filepath.EvalSymlinks(root)
	if err != nil {
		return "", failf(ErrNotFound, "%s is gone", root)
	}
	f, err := filepath.EvalSymlinks(full)
	if err != nil {
		return "", failf(ErrNotFound, "%s is gone", full)
	}
	if rel, err := filepath.Rel(r, f); err != nil || rel == "." || strings.HasPrefix(rel, "..") {
		return "", failf(ErrForbidden, "%s leads outside the row", full)
	}
	fi, err := os.Stat(f)
	if err != nil || !fi.Mode().IsRegular() {
		return "", failf(ErrNotFound, "%s is not a file", full)
	}
	return f, nil
}
