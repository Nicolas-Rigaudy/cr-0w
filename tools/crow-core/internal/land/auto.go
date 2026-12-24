package land

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// Automatic landings (item_552): a finished run of a personal project whose registry says `land: auto`
// goes through the stage like an autopilot run, without a flag or a tap: one review,
// at most one repair run. What stops it for good is the owner's Land on main ask, with the step and the cause.

// auto reports whether finished runs of p land by themselves. flags are the switches of `crow land`:
// off holds an auto project.
func (p Project) auto(flags map[string]bool) bool {
	on, set := flags[p.Name]
	return p.Scope == "personal" && p.Land == "auto" && len(p.Check) > 0 && (on || !set)
}

// flagged reports whether autopilot runs of p enter the stage (`crow land on`). land: ask wins.
func (p Project) flagged(flags map[string]bool) bool { return flags[p.Name] && p.Land != "ask" }

// Switches are the projects switched with `crow land on|off`.
func (s Store) Switches() (map[string]bool, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	f, err := s.read()
	return f.Projects, err
}

// Autos names the projects whose finished runs land by themselves, and the auto ones `crow land off` holds.
func (s Store) Autos(projects []Project) (autos, held []string, err error) {
	flags, err := s.Switches()
	if err != nil {
		return nil, nil, err
	}
	for _, p := range projects {
		if p.auto(flags) {
			autos = append(autos, p.Name)
		} else if p.auto(nil) {
			held = append(held, p.Name)
		}
	}
	return autos, held, nil
}

// autoFile remembers what the finished rows forget once they leave their window.
type autoFile struct {
	Since map[string]string            `json:"since"` // project: when its runs started to land by themselves
	Kept  map[string]map[string]string `json:"kept"`  // project, branch: the run the owner kept on its branch
}

func (s Store) readAuto() (autoFile, error) {
	f := autoFile{}
	b, err := os.ReadFile(s.Auto)
	if err == nil {
		if err = json.Unmarshal(b, &f); err != nil {
			return f, fmt.Errorf("%s: %w", s.Auto, err)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return f, err
	}
	if f.Since == nil {
		f.Since = map[string]string{}
	}
	if f.Kept == nil {
		f.Kept = map[string]map[string]string{}
	}
	return f, nil
}

// syncAuto stamps the projects that became auto, forgets those that no longer are, and keeps the
// branches the owner kept. Only the land tick writes the file.
func (s Store) syncAuto(projects []Project, runs []Run, flags map[string]bool, now time.Time) (autoFile, error) {
	f, err := s.readAuto()
	if err != nil {
		return f, err
	}
	changed := false
	for _, p := range projects {
		switch _, stamped := f.Since[p.Name]; {
		case p.auto(flags) && !stamped:
			f.Since[p.Name], changed = now.UTC().Format(time.RFC3339), true
		case !p.auto(flags) && stamped:
			delete(f.Since, p.Name)
			changed = true
		}
	}
	for _, r := range runs {
		kept := f.Kept[r.Project]
		switch {
		case r.Branch == "" || r.Status != "done":
		case r.Dismissed && r.Unlanded > 0 && kept[r.Branch] == "":
			if kept == nil {
				f.Kept[r.Project] = map[string]string{}
			}
			f.Kept[r.Project][r.Branch], changed = r.RunID, true
		case !r.Dismissed && kept[r.Branch] == r.RunID:
			delete(kept, r.Branch)
			changed = true
		}
	}
	if !changed {
		return f, nil
	}
	b, err := json.MarshalIndent(f, "", " ")
	if err != nil {
		return f, err
	}
	if err := os.MkdirAll(filepath.Dir(s.Auto), 0o755); err != nil {
		return f, err
	}
	tmp := s.Auto + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o644); err != nil {
		return f, err
	}
	return f, os.Rename(tmp, s.Auto)
}

// autoView is what decides about automatic landings, read together.
type autoView struct {
	flags    map[string]bool
	file     autoFile
	runs     []Run // newest first
	outcomes map[string]Outcome
}

// holds says why run r may not land by itself, empty when it may.
func (v autoView) holds(r Run, p Project) string {
	since, stamped := v.file.Since[p.Name]
	switch {
	case !p.auto(v.flags):
		return "its project does not land by itself"
	case !stamped:
		return "its project was never activated"
	case r.Status != "done":
		return "it ended " + r.Status
	case r.Dismissed || v.file.Kept[p.Name][r.Branch] != "":
		return "the owner kept its branch"
	case !r.Auto:
		return cmp.Or(r.AutoWhy, "crow-runs does not clear it")
	case r.Unclear != "" || r.Unlanded == 0 || r.Branch == "" || r.Branch == cmp.Or(r.Main, "main"):
		return "it has no branch to land"
	case strings.HasPrefix(r.Label, "land-"):
		return "it is a run of the land stage"
	}
	ended, err1 := time.Parse(time.RFC3339, r.Ended)
	from, err2 := time.Parse(time.RFC3339, since)
	if err1 != nil || err2 != nil || !ended.After(from) {
		return "it ended before its project was activated"
	}
	if laterRun(v.runs, r, r.Branch) {
		return "a later run worked on its branch"
	}
	for id, o := range v.outcomes {
		if id == r.RunID {
			return "its landing was tried"
		}
		at, err := time.Parse(time.RFC3339, o.TS)
		if o.Project == r.Project && o.Branch == r.Branch && (err != nil || !at.Before(ended)) {
			return "its branch was tried since"
		}
	}
	if !inWorktrees(p.Path, r.Cwd) {
		return "its worktree is gone"
	}
	return ""
}

// AutoRuns are the finished runs that land by themselves, by run id, with the words for what comes
// next: those in the stage, and those the next tick takes in.
func (s Store) AutoRuns(projects []Project, runs []Run) (map[string]string, error) {
	flags, err1 := s.Switches()
	file, err2 := s.readAuto()
	outcomes, err3 := s.Outcomes()
	works, err4 := s.Works()
	if err := errors.Join(err1, err2, err3, err4); err != nil {
		return nil, err
	}
	v := autoView{flags, file, runs, outcomes}
	out := map[string]string{}
	for _, r := range runs {
		i := slices.IndexFunc(projects, func(p Project) bool { return p.Name == r.Project })
		if i < 0 {
			continue
		}
		words := "after a review and the check"
		j := slices.IndexFunc(works, func(w Item) bool {
			return w.ID == r.RunID || w.Project == r.Project && w.Branch == r.Branch
		})
		if j < 0 && v.holds(r, projects[i]) != "" {
			continue
		}
		if j >= 0 {
			if !works[j].Auto || works[j].ID != r.RunID || v.itemHeld(works[j], projects[i]) != "" {
				continue
			}
			switch works[j].State {
			case stReviewing:
				words = "after its review, under way, and the check"
			case stRepair:
				words = "after a repair of its branch and the check"
			case stRepairing:
				words = "after the repair of its branch, under way, and the check"
			case stLand:
				words = "after the check, its review is clean"
				if wait := works[j].WaitWords(); wait != "" {
					words = "after a wait " + wait
				}
			}
			if works[j].State == stLand && works[j].Repaired {
				words = "after the check, its branch was repaired"
			}
			if why := works[j].PushWait; why != "" {
				words = "once " + works[j].Main + " is pushed: " + why
			}
		}
		out[r.RunID] = words
	}
	for _, w := range works { // autopilot runs of a flagged project ask, but for this wait
		wait := w.WaitWords()
		if wait == "" || w.Auto || w.Tap != "" || w.State != stLand {
			continue
		}
		if slices.ContainsFunc(projects, func(p Project) bool { return p.Name == w.Project && p.flagged(flags) }) {
			out[w.ID] = "after a wait " + wait
		}
	}
	return out, nil
}

// view reads the stage's facts again: a switch, a Keep on branch or a new run may have come since the tick started.
func (s *stage) view() (autoView, error) {
	flags, err1 := s.st.Switches()
	file, err2 := s.st.readAuto()
	runs, err3 := s.d.Finished()
	return autoView{flags, file, runs, s.outcomes}, errors.Join(err1, err2, err3)
}

// autoHeld says why the automatic item w may not go on, empty when it may.
func (s *stage) autoHeld(w Item) (string, error) {
	v, err := s.view()
	if err != nil {
		return "", err
	}
	return v.itemHeld(w, s.projects[w.Project]), nil
}

// itemHeld says why the automatic item w of p may not go on, empty when it may.
func (v autoView) itemHeld(w Item, p Project) string {
	held := !p.auto(v.flags) || v.file.Kept[w.Project][w.Branch] != ""
	i := slices.IndexFunc(v.runs, func(r Run) bool { return r.RunID == w.ID })
	if i < 0 { // out of the window: the switch and the kept branches still count
		if held {
			return "it is held"
		}
		return ""
	}
	r := v.runs[i]
	// A repair that rewrote the commits leaves crow-runs none of the run's own to find. Rebased on a newer
	// main, the row then names the branch with nothing unlanded: it read main's own commits.
	lost := w.Repaired && r.Unlanded == 0 && r.AutoWhy == ""
	// A repair that rebases detaches HEAD: until it ends, crow-runs does not find the branch in its worktree.
	rebasing := w.State == stRepairing && (r.Unclear != "" || r.Branch != w.Branch)
	if !r.Dismissed && (lost || rebasing) {
		if held {
			return "it is held"
		}
		r.Cwd = w.Cwd // the row may name neither its branch nor its worktree
		if laterRun(v.runs, r, w.Branch) {
			return "a later run worked on its branch"
		}
		return ""
	}
	return v.holds(r, p)
}

// autoStop names the step and the cause that keep the automatic item w from landing as its folder and
// main stand now. A landing would push the unpushed commits of main too: only the owner decides that,
// except for commits of Executions rows alone (Record leaves them there).
func (s *stage) autoStop(w Item) (step, why string) {
	l := &lander{d: s.d, run: w.run()}
	if st, err := os.Stat(w.Cwd); err != nil || !st.IsDir() {
		return StepWorktree, "run worktree is gone"
	}
	if why := l.settle(w.Cwd, w.Branch, w.Main); why != "" {
		return StepWorktree, why
	}
	top, err := l.git(w.Cwd, "rev-parse", "--show-toplevel")
	if err != nil {
		return StepWorktree, err.Error()
	}
	loose, err := l.git(top, "ls-files", "--others", "--exclude-standard", "-z")
	if err != nil {
		return StepWorktree, err.Error()
	}
	if loose = strings.Trim(loose, "\x00"); loose != "" {
		return StepWorktree, "run worktree has untracked files: " + nameFiles(strings.Split(loose, "\x00"))
	}
	if remote := l.remote(w.Cwd); remote != "" {
		n, err := l.unpushed(top, remote, w.Main)
		if err != nil {
			return StepDiverged, err.Error()
		}
		if n > 0 {
			return StepDiverged, fmt.Sprintf("%s holds unpushed commits (%d), landing would push them too", w.Main, n)
		}
	}
	return "", ""
}

// veto is asked right before main moves: the checks took minutes.
func (s *stage) veto(w Item) func() (step, why string) {
	return func() (string, string) {
		why, err := s.autoHeld(w)
		if err != nil {
			why = err.Error()
		}
		if why != "" {
			return StepScope, why
		}
		return s.autoStop(w)
	}
}
