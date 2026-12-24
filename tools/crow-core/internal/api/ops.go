package api

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"crow-core/contract"
	"crow-core/internal/ops"
	"crow-core/internal/queue"
)

// OpsSection is the ops timeline (item_257): built on read from the usage, dispatch,
// sessions, projects and jobs sections plus the store. ?day=YYYY-MM-DD or ?week=YYYY-Www
// picks the days; today when neither is set.
const OpsSection = "ops"

var opsInputs = []string{"usage", "dispatch", "sessions", "projects", "jobs", "plan"}

// badParam is a query parameter the section cannot read: a 400.
type badParam struct{ msg string }

func (e badParam) Error() string { return e.msg }

func (s *Server) ops(r *http.Request) (Section, error) {
	now := s.o.Now()
	out, days, err := opsDays(now, r.URL.Query().Get("day"), r.URL.Query().Get("week"))
	if err != nil {
		return Section{}, err
	}
	in, updated, stale, err := s.opsInput(now, days, true)
	if err != nil {
		return Section{}, err
	}
	o := ops.Build(in)
	if s.opsLog != nil {
		lines, err := ops.ReadLog(s.opsLog.Path)
		if err != nil {
			stale = append(stale, "state log: "+err.Error())
		}
		o = ops.Merge(o, lines, now)
	}
	o = ops.Tidy(o, in.Projects)
	o = withSignals(o, s.runSignals())
	o.Day, o.Week = out.Day, out.Week
	sec := Section{Section: OpsSection, Data: o, UpdatedAt: updated, Version: hash(o)}
	if len(stale) > 0 {
		sec.Stale, sec.Error = true, strings.Join(stale, "; ")
		sec.Version = hash([]any{sec.Version, sec.Error})
	}
	return sec, nil
}

// opsInput reads the ops inputs. ask marks the sections requested; the state log
// observer only peeks at the last good bodies, so an idle phone costs no script runs.
func (s *Server) opsInput(now time.Time, days []string, ask bool) (in ops.Input, updated *string, stale []string, err error) {
	in = ops.Input{Now: now, Days: days, AFK: afkJobs(s.o.StateDir), Launches: launchQueue(s.o.StateDir), MaxRuns: 2}
	if s.o.MaxRuns != nil {
		in.MaxRuns = s.o.MaxRuns()
	}
	for _, name := range opsInputs {
		e := s.ext[name]
		if e == nil {
			continue
		}
		sec := s.extSection(e, ask)
		if name == "dispatch" {
			sec = dedupeAgents(sec)
		}
		if sec.Stale {
			stale = append(stale, name+": "+sec.Error)
		}
		if sec.UpdatedAt != nil && (updated == nil || *sec.UpdatedAt > *updated) {
			updated = sec.UpdatedAt
		}
		m, _ := sec.Data.(map[string]any)
		switch name {
		case "usage":
			in.Usage = m
		case "dispatch":
			in.Dispatch = m
		case "sessions":
			in.Sessions = m
		case "projects":
			in.Projects = m
		case "jobs":
			in.Jobs = sec.Data
		case "plan":
			in.Plan = ops.ReadPlan(m)
		}
	}
	s.mu.Lock()
	err = s.syncStore()
	if err == nil {
		in.Missions = slices.Clone(s.storeMissions())
	}
	s.mu.Unlock()
	return in, updated, stale, err
}

// ObserveOps appends the state of today's live lanes to the ops state log, one line per
// state change. The serve tick calls it; it refreshes the dispatch section first. It does
// nothing without a state dir.
func (s *Server) ObserveOps() error {
	if s.opsLog == nil {
		return nil
	}
	_, _ = s.recent("dispatch") // a failed read leaves the last good rows
	now := s.o.Now()
	in, _, _, err := s.opsInput(now, []string{now.Format(time.DateOnly)}, false)
	if err != nil {
		return err
	}
	return s.opsLog.Observe(now, ops.Build(in).Lanes)
}

// opsDays reads ?day or ?week into the days to build, in now's location.
func opsDays(now time.Time, day, week string) (contract.Ops, []string, error) {
	switch {
	case day != "" && week != "":
		return contract.Ops{}, nil, badParam{"day and week are exclusive"}
	case week != "":
		mon, err := isoWeek(week, now.Location())
		if err != nil {
			return contract.Ops{}, nil, err
		}
		var days []string
		for i := range 7 {
			days = append(days, mon.AddDate(0, 0, i).Format(time.DateOnly))
		}
		return contract.Ops{Week: week}, days, nil
	case day == "":
		day = now.Format(time.DateOnly)
	}
	if _, err := time.ParseInLocation(time.DateOnly, day, now.Location()); err != nil {
		return contract.Ops{}, nil, badParam{"day must be YYYY-MM-DD"}
	}
	return contract.Ops{Day: day}, []string{day}, nil
}

// isoWeek is the Monday of ISO week "YYYY-Www".
func isoWeek(s string, loc *time.Location) (time.Time, error) {
	var y, w int
	if n, err := fmt.Sscanf(s, "%4d-W%2d", &y, &w); err != nil || n != 2 || len(s) != 8 || w < 1 || w > 53 {
		return time.Time{}, badParam{"week must be YYYY-Www"}
	}
	jan4 := time.Date(y, 1, 4, 0, 0, 0, 0, loc)
	mon := jan4.AddDate(0, 0, -((int(jan4.Weekday())+6)%7)+(w-1)*7)
	if _, wk := mon.ISOWeek(); wk != w {
		return time.Time{}, badParam{"no week " + s}
	}
	return mon, nil
}

// queueOf is the queue in start order, nil without a state dir or when unreadable (the
// queue routes report the error).
func queueOf(state, typ string) []queue.Entry {
	if state == "" {
		return nil
	}
	all, err := queue.NewStore(state).List()
	if err != nil {
		return nil
	}
	return slices.DeleteFunc(all, func(e queue.Entry) bool { return e.Type != typ })
}

// afkJobs lists the queued AFK jobs whose file exists, in order. The id is the job file, the
// title its name without "job-" and ".md", order prefix and dashes dropped (job-01-crow-checks.md is "crow checks").
func afkJobs(state string) []contract.OpsQueued {
	var out []contract.OpsQueued
	for _, e := range queueOf(state, queue.TypeJob) {
		if _, err := os.Stat(filepath.Join(state, "afk", filepath.FromSlash(e.Job))); err == nil {
			out = append(out, contract.OpsQueued{Kind: "afk", ID: e.Job, Title: jobTitle(e.Job)})
		}
	}
	return out
}

func jobTitle(path string) string {
	n := strings.TrimSuffix(strings.TrimPrefix(filepath.Base(path), "job-"), ".md")
	if i := strings.IndexByte(n, '-'); i > 0 && strings.Trim(n[:i], "0123456789") == "" {
		n = n[i+1:] // job order prefix: "01-audit"
	}
	return strings.ReplaceAll(n, "-", " ")
}

// launchQueue is the queued launches (crow-children enqueue, item_413), in start order, then the
// starts a dispatch refused (item_555): failed for good, or tried again on each tick.
func launchQueue(state string) []ops.Launch {
	var out []ops.Launch
	for _, e := range queueOf(state, queue.TypeLaunch) {
		out = append(out, ops.Launch{ID: e.ID, Kind: e.Kind, Project: e.Project, Account: e.Account, Why: e.Why,
			QueuedAt: e.QueuedAt, Task: launchName(e.Argv), Failed: e.Failed != "", Cause: e.LastError})
	}
	for _, e := range queueOf(state, queue.TypeStart) {
		if e.LastError != "" {
			out = append(out, ops.Launch{ID: e.ID, Kind: "run", Project: e.Project, Account: e.Account, Why: e.LastError,
				QueuedAt: e.Created, Task: e.Title, Failed: e.Failed != "", Cause: e.LastError})
		}
	}
	return out
}

// launchName says what a queued command starts: its --task, else the backlog item of a run
// ("core serves one unit per mission (item 494)"), else the run's label ("fix ci price").
func launchName(argv []string) string {
	var item, label string
	for i, a := range argv {
		if i+1 >= len(argv) {
			break
		}
		switch a {
		case "--task":
			return argv[i+1]
		case "--logics":
			item = argv[i+1]
		case "dispatch": // crow-runs dispatch <project> <label>
			if i+2 < len(argv) && !strings.HasPrefix(argv[i+1], "-") && !strings.HasPrefix(argv[i+2], "-") {
				label = argv[i+2]
			}
		}
	}
	if p := strings.SplitN(item, "_", 3); len(p) == 3 && p[2] != "" {
		return strings.ReplaceAll(p[2], "_", " ") + " (" + p[0] + " " + p[1] + ")"
	}
	return strings.ReplaceAll(label, "-", " ")
}
