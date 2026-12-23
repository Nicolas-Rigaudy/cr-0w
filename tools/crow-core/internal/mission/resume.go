package mission

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"crow-core/contract"
	"crow-core/internal/brief"
)

// Resume modes recorded in the tick line and the run_start event.
const (
	ResumeContinue = "continue" // cdx --continue-run of the last run, same account and sandbox
	ResumeCold     = "cold"     // a fresh run from brief.md, which holds every answers file
)

// ResumeNote is the prompt file of a continued run: the answers since the last run.
const ResumeNote = "resume.md"

// coldFallback lists the cdx refusals of --continue-run that a cold run still serves
// (item_116): the isolated workspace or its conversation is gone, the sandbox settings
// changed, the transcript expired or the run is unknown to cdx.
var coldFallback = map[string]bool{
	"continue_run_workspace_gone":    true,
	"continue_run_settings_mismatch": true,
	"continue_run_unavailable":       true,
	"continue_run_not_found":         true,
}

// lastRun is the most recent ended run of a mission, or nil.
func lastRun(m contract.Mission) *contract.Run {
	for i := len(m.Runs) - 1; i >= 0; i-- {
		if m.Runs[i].Ended != nil {
			return &m.Runs[i]
		}
	}
	return nil
}

// resume starts the next run of an answered mission. It continues the last run natively
// unless cold is asked (the mission moves account, item_115 "move"); a continuation cdx
// refuses with a coldFallback code becomes a cold run, logged as an incident. Either way
// brief.md is rewritten first, so a cold run on any account restarts from files alone.
// A nil line with an error means nothing started.
func (env Env) resume(r Runner, m contract.Mission, k *contract.Kind, cold, overCap bool) (*TickLine, error) {
	prev := lastRun(m)
	if prev == nil {
		return env.start(r, m, k, overCap)
	}
	// Held until the notes are marked: the hook of the new run shows none twice.
	unlock, err := brief.LockSteer(env.dir(m.ID))
	if err != nil {
		return nil, err
	}
	defer unlock()
	dir, in, err := env.Brief(m.ID)
	if err != nil {
		return nil, err
	}
	if err := brief.Write(dir, in); err != nil {
		return nil, err
	}
	label := in.Key
	if label == "" {
		label = brief.Key(m)
	}
	next := brief.Version(in.Answers) // the version the brief asks for
	mode, fellBack := ResumeCold, ""
	var s Started
	if !cold {
		retry, err := env.lastRetry(m.ID)
		if err != nil {
			return nil, err
		}
		if m.RaisedUSD > 0 {
			retry.Cause = budgetRaised
		}
		note, err := writeResumeNote(dir, m.ID, min(prev.Version, next-1), next, in.Answers, retry, in.Notes, in.Steer)
		if err != nil {
			return nil, err
		}
		d := dispatchFor(m, k, dir, label, note, env.NotesDir != "")
		d.ContinueRun, d.OverCap = prev.Run, m.OverCap
		s, err = r.Dispatch(d)
		var de *DispatchError
		switch {
		case err == nil:
			mode = ResumeContinue
		case errors.As(err, &de) && coldFallback[de.Code]:
			fellBack = de.Error()
		default:
			return nil, err
		}
	}
	if mode == ResumeCold {
		d := dispatchFor(m, k, dir, label, filepath.Join(dir, "brief.md"), env.NotesDir != "")
		d.Resumes, d.OverCap = prev.Run, m.OverCap
		if s, err = r.Dispatch(d); err != nil {
			return nil, err
		}
	}
	markErr := markSteer(dir, in.Steer)
	ts := env.Now().Format(time.RFC3339)
	out := &TickLine{Mission: m.ID, Run: s.RunID}
	if fellBack != "" {
		detail := "continue of " + prev.Run + " refused, resumed cold: " + fellBack
		if err := env.append(m.ID, "core", "incident", ts, contract.IncidentData{Cause: "continue_refused", Detail: &detail}); err != nil {
			return out, err
		}
	}
	if err := env.append(m.ID, "core", "state", ts, contract.StateData{From: "queued", To: "running"}); err != nil {
		return out, err
	}
	of := prev.Run
	sd := contract.RunStartData{Run: s.RunID, AccountClass: m.Scope, Cold: mode == ResumeCold, Version: next, ResumeOf: &of}
	if s.Account != "" {
		sd.Account = &s.Account
	}
	if err := env.append(m.ID, "core", "run_start", ts, sd); err != nil {
		return out, err
	}
	out.State, out.Detail = "running", fmt.Sprintf("%s resume of %s on %s", mode, prev.Run, s.Account)+overCapNote(overCap)
	return out, markErr
}

// writeResumeNote writes the prompt of a continued run: every answer given since version
// last, quoted, the questions of the previous version that each need a response, and the
// version to write next. retry is the incident of a version core sent back (missing
// responses, or a block that did not parse), or empty. It names no path: the answers are
// inline. Unread steer notes come first.
func writeResumeNote(dir, id string, last, next int, answers []brief.Answer, retry retry, notes []string, steer []brief.Steer) (string, error) {
	var b strings.Builder
	b.WriteString("# Resume\n\n")
	b.WriteString(brief.SteerSection(steer))
	switch retry.Cause {
	case ResponsesMiss:
		fmt.Fprintf(&b, "core rejected your last file: %s. Write it again with a response for each ref named below.\n\n", retry.Detail)
	case ReportParse:
		fmt.Fprintf(&b, "core could not read your last file: %s. Write the next version with a valid crow block and run `%s` on it before you end.\n\n", retry.Detail, brief.CheckCommand)
	}
	var said strings.Builder
	n := 0
	for _, a := range answers {
		if a.Version < last {
			continue
		}
		n++
		fmt.Fprintf(&said, "\n## Answer to version %d (%s)\n\n", a.Version, a.Verb)
		if a.Words != "" {
			said.WriteString(a.Words + "\n")
		} else {
			said.WriteString("(no words)\n")
		}
	}
	switch {
	case retry.Cause == budgetRaised:
		b.WriteString("Your last run was cut by its budget before it wrote its file. The owner raised the budget once: continue from where you stopped and write the file first.\n")
	case n == 0:
		return "", fmt.Errorf("no answers file since version %d to resume from", last)
	default:
		b.WriteString("The owner answered. Read the answers below, then continue the mission from the brief you already have.\n")
	}
	b.WriteString(said.String())
	if len(notes) > 0 {
		b.WriteString("\n## Owner notes\n\nMessages the owner left for this mission. Take them into account.\n\n")
		for _, t := range notes {
			b.WriteString("- " + t + "\n")
		}
	}
	fmt.Fprintf(&b, "\nWrite version %d next, with the same rules as the brief. Quote each answer in its Responses. The numbered points are a1, a2 and so on, counted per answer section: give each its own `responses` entry with `ref: aN`.\n", next)
	if ids := questionIDs(dir, id, next-1); len(ids) > 0 {
		fmt.Fprintf(&b, "\nVersion %d asked %s. Give each its own `responses` entry with `ref: qK`: outcome `done` when answered, `withdrawn` when dropped, `replaced` when rewritten as a new question (note: `replaced by q4`).\n",
			next-1, strings.Join(ids, ", "))
	}
	path := filepath.Join(dir, ResumeNote)
	return path, os.WriteFile(path, []byte(b.String()), 0o600)
}

// questionIDs are the question ids of the version n file, or none.
func questionIDs(dir, id string, n int) []string {
	_, cb, _ := versionFile(dir, id, n)
	if cb == nil || cb.Questions == nil {
		return nil
	}
	var ids []string
	for _, q := range *cb.Questions {
		ids = append(ids, q.ID)
	}
	return ids
}
