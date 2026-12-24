package land

// The owner's Land taps. A tap is an Item of the stage in state tapped: it waits there for the landing
// under way or a core restart, then lands in tap order. The stage file keeps it across a restart.

import (
	"cmp"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// stTapped is a branch the owner tapped Land on: it lands next, without a review.
const stTapped = "tapped"

// tapTime has a fixed width: taps sort as text.
const tapTime = "2006-01-02T15:04:05.000000000Z"

var errKnown = errors.New("already tapped")

// Tap puts the run in the stage as the owner's tap. A branch already in the stage skips its review and
// waits for its repair when one goes. fresh is false when the run waits or lands already.
func (s Store) Tap(r Run, now time.Time) (fresh bool, err error) {
	err = s.updateStage(func(all []Item) ([]Item, error) {
		if _, on := Landing()[r.RunID]; on {
			return nil, errKnown
		}
		at := now.UTC().Format(tapTime)
		for _, w := range all {
			if t, err := time.Parse(tapTime, w.Tap); err == nil && w.Tap >= at {
				at = t.Add(1).Format(tapTime) // after every earlier tap, also when the clock went back
			}
		}
		i := slices.IndexFunc(all, func(w Item) bool {
			return w.ID == r.RunID || w.Project == r.Project && w.Branch == r.Branch
		})
		if i < 0 {
			return append(all, Item{ID: r.RunID, Project: r.Project, Branch: r.Branch, Main: cmp.Or(r.Main, "main"),
				Cwd: r.Cwd, Ref: r.Ref, State: stTapped, Since: now.UTC().Format(time.RFC3339), Tap: at}), nil
		}
		w := &all[i]
		if _, on := Landing()[w.ID]; on || w.Tap != "" && w.ID == r.RunID {
			return nil, errKnown
		}
		w.Taken, w.PushWait = w.Taken || w.Auto, ""             // the tap pushes main as it is
		w.ID, w.Tap, w.Auto = r.RunID, cmp.Or(w.Tap, at), false // the row of this run shows it from now on
		w.WaitUntil, w.WaitFor = "", ""                         // the tap tries at once
		if w.State != stRepairing {
			w.State, w.Since = stTapped, now.UTC().Format(time.RFC3339)
		}
		return all, nil
	})
	if errors.Is(err, errKnown) {
		return false, nil
	}
	return err == nil, err
}

// Untap takes a tap back out of the stage: it could not be logged.
func (s Store) Untap(id string) error {
	return s.updateStage(func(all []Item) ([]Item, error) {
		i := slices.IndexFunc(all, func(w Item) bool { return w.ID == id })
		if i >= 0 && all[i].State == stTapped {
			return slices.Delete(all, i, i+1), nil
		}
		if i >= 0 {
			all[i].Tap, all[i].Auto, all[i].Taken = "", all[i].Taken, false // its repair goes on
		}
		return all, nil
	})
}

// Taps are the owner's taps that did not land yet, in tap order. Those in repair come along.
func (s Store) Taps() ([]Item, error) {
	all, err := s.Works()
	out := slices.DeleteFunc(all, func(w Item) bool { return w.Tap == "" })
	slices.SortStableFunc(out, func(a, b Item) int { return cmp.Compare(a.Tap, b.Tap) })
	return out, err
}

// NextTap is the first tap of the project that can land. One that waits for a dirty main checkout lets
// the others pass. The run ids in tried are left out.
func (s Store) NextTap(project string, tried ...string) (Item, bool, error) {
	taps, err := s.Taps()
	taps = slices.DeleteFunc(taps, func(w Item) bool {
		return w.Project != project || w.State != stTapped || slices.Contains(tried, w.ID)
	})
	i := slices.IndexFunc(taps, func(w Item) bool { return w.WaitUntil == "" })
	if i < 0 && len(taps) > 0 {
		i = 0
	}
	if err != nil || i < 0 {
		return Item{}, false, err
	}
	return taps[i], true, nil
}

// InRepair reports whether a repair run comes before the landing.
func (w Item) InRepair() bool { return w.State == stRepair || w.State == stRepairing }

// ClaimTap claims the project for its next tap. ok is false when none waits, or when a landing or a
// waiting core restart goes first. The run ids in tried are left out.
func (s Store) ClaimTap(project string, tried ...string) (w Item, ok bool, err error) {
	for {
		w, ok, err := s.NextTap(project, tried...)
		if err != nil || !ok || !TryStart(project, w.ID) {
			return Item{}, false, err
		}
		// Read again under the claim: another caller may have landed it in between.
		now, ok, err := s.NextTap(project, tried...)
		if err == nil && ok && now.ID == w.ID {
			return now, true, nil
		}
		Finish(project)
		if err != nil {
			return Item{}, false, err
		}
	}
}

// LandTap lands a claimed tap and records its end. A conflict or a red check goes to the repair run when
// landing is on for the project and the branch had none: repair is true, and the tap lands after it. The
// branch of an automatic item keeps its repair when the owner taps it.
// An empty Outcome means the owner dismissed the run. An error leaves the tap waiting, ErrDirty for a
// main checkout that may be clean at the next tick.
func (s Store) LandTap(w Item, d Deps) (o Outcome, p Project, repair bool, err error) {
	runs, err := d.Finished()
	if err != nil {
		return o, p, false, err
	}
	if slices.ContainsFunc(runs, func(r Run) bool { return r.RunID == w.ID && r.Dismissed }) {
		return o, p, false, s.drop(w.ID)
	}
	projects, err := d.Projects()
	if err != nil {
		return o, p, false, err
	}
	if i := slices.IndexFunc(projects, func(x Project) bool { return x.Name == w.Project }); i >= 0 {
		p = projects[i]
	}
	if (&stage{}).onMain(w) { // landed by hand, or by a core that stopped before it wrote so
		tip, _ := Git(w.Cwd, "rev-parse", "HEAD")
		o = Outcome{TS: time.Now().UTC().Format(time.RFC3339), RunID: w.ID, Project: w.Project, Branch: w.Branch, Main: w.Main, State: "landed", Commit: tip}
	} else {
		o = Land(w.run(), p, d)
	}
	if waits, err := s.waitDirty(&w, o, now(d)); err != nil {
		return Outcome{}, p, false, err
	} else if waits {
		return Outcome{}, p, false, ErrDirty
	}
	on, err := s.On()
	if flags, ferr := s.Switches(); ferr == nil && w.Taken && p.auto(flags) {
		on = append(on, w.Project)
	}
	if err == nil && slices.Contains(on, w.Project) && w.repairable(o, p) {
		w.WaitUntil, w.WaitFor = "", ""
		w.Step, w.Cause, w.State, w.Since = o.Step, o.Reason, stRepair, time.Now().UTC().Format(time.RFC3339)
		return o, p, true, s.save(w)
	}
	if err := s.Record(o); err != nil {
		return o, p, false, errors.Join(err, s.drop(w.ID)) // main may have moved: never land it twice
	}
	return o, p, false, s.drop(w.ID)
}

// repairable reports whether the stopped landing o goes to the one repair run of w.
func (w Item) repairable(o Outcome, p Project) bool {
	return o.State != "landed" && (o.Step == StepRebase || o.Step == StepCheck && len(p.Check) > 0) && !w.Repaired && w.Branch != w.Main
}

// StepWords names a step for the owner.
func StepWords(step string) string {
	words := map[string]string{
		StepWorktree: "the run's own folder", StepMainDirty: "the main checkout", StepFetch: "the fetch of main",
		StepDiverged: "two versions of main", StepRebase: "the rebase on main", StepCheck: "the checks",
		StepMerge: "the move of main", StepPrepush: "the check before the push", StepPush: "the push",
		StepScope: "the project's scope", StepReview: "the review", StepRepair: "the repair", StepDraft: "the MR draft",
	}
	return cmp.Or(words[step], step, "a step")
}

// Say is the outcome in plain words, with name for the run.
func (o Outcome) Say(name string) string {
	if o.State == "landed" {
		return fmt.Sprintf("%s landed on %s", name, o.Main)
	}
	return fmt.Sprintf("%s did not land. It stopped at %s: %s", name, StepWords(o.Step), o.Reason)
}

// inWay lists the files that differ between from and to and are edited, staged or untracked in the
// checkout holder. A fast-forward keeps every other file as it is. Git refuses it for these ones, except
// for an ignored file, which it would overwrite.
func (l *lander) inWay(holder, from, to string) ([]string, error) {
	list := func(args ...string) (map[string]bool, error) {
		out, err := l.git(holder, args...)
		set := map[string]bool{}
		for _, f := range strings.Split(out, "\x00") {
			if f != "" {
				set[f] = true
			}
		}
		return set, err
	}
	touched, err := list("diff", "--name-only", "--no-renames", "-z", from, to)
	if err != nil || len(touched) == 0 {
		return nil, err
	}
	edited, err := list("diff", "--name-only", "--no-renames", "-z", "HEAD")
	if err != nil {
		return nil, err
	}
	staged, err := list("diff", "--cached", "--name-only", "--no-renames", "-z")
	if err != nil {
		return nil, err
	}
	tracked, err := list("ls-files", "-z")
	if err != nil {
		return nil, err
	}
	hit := map[string]bool{}
	for f := range touched {
		if edited[f] || staged[f] {
			hit[f] = true
			continue
		}
		if tracked[f] {
			continue
		}
		if _, err := os.Lstat(filepath.Join(holder, f)); err == nil {
			hit[f] = true
		}
		for dir := filepath.Dir(f); dir != "."; dir = filepath.Dir(dir) { // an untracked file where a folder comes
			if st, err := os.Lstat(filepath.Join(holder, dir)); err == nil && !st.IsDir() && (!tracked[dir] || edited[dir] || staged[dir]) {
				hit[dir] = true
			}
		}
	}
	out := make([]string, 0, len(hit))
	for f := range hit {
		out = append(out, f)
	}
	slices.Sort(out)
	return out, nil
}

// blocked says why the checkout of main cannot take the commits from..to, empty when it can.
func (l *lander) blocked(holder, main, from, to string) string {
	for _, ref := range []string{"MERGE_HEAD", "CHERRY_PICK_HEAD"} {
		if _, err := l.git(holder, "rev-parse", "-q", "--verify", ref); err == nil {
			return "a merge or cherry-pick is open in the " + main + " checkout. Finish or abort it there, then land again"
		}
	}
	files, err := l.inWay(holder, from, to)
	if err != nil {
		return "the " + main + " checkout could not be read: " + err.Error()
	}
	if len(files) == 0 {
		return ""
	}
	l.files = nameFiles(files)
	return "this work also changes files that are not committed in the " + main + " checkout: " + nameFiles(files) + ". Commit or undo them there, then land again"
}

// nameFiles lists five files and counts the rest.
func nameFiles(files []string) string {
	if n := len(files) - 5; n > 0 {
		return strings.Join(files[:5], ", ") + fmt.Sprintf(" and %d more", n)
	}
	return strings.Join(files, ", ")
}
