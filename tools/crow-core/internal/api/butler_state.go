package api

// The live state core adds to each owner message to the butler (item_540): what moves, what waits
// on the owner, the quota left per account and the last launches, so a state question needs no look-up.

import (
	"fmt"
	"math"
	"slices"
	"strings"
	"time"

	"crow-core/contract"
)

const (
	// butlerStateMax caps the block in bytes: under 500 tokens at 2.4 bytes per token, which is
	// low for text full of ids and times.
	butlerStateMax = 1200
	// butlerStateRows is the most rows one list shows; the block drops rows to fit the cap.
	butlerStateRows = 5
	// butlerStateOld is the age past which a section is refreshed before the block is written.
	butlerStateOld = 15 * time.Second
	// butlerStateWait bounds that refresh. A section whose last read took longer is not waited for:
	// the block shows its age and the next message gets the new data (crow-runs json takes 4 to 10 s).
	butlerStateWait = time.Second
)

// stateList is one line of the block: its true count and its rows, most urgent first.
type stateList struct {
	name string
	rows []string
}

// ButlerState is the live state for an owner message, as core serves it now.
func (s *Server) ButlerState() string {
	s.freshen("dispatch", "sessions")
	now := s.o.Now()
	var lists []stateList
	var notes, ages []string
	inbox := s.openInbox()

	if items, err := s.work(); err != nil {
		notes = append(notes, "work feed failed")
	} else {
		var left []contract.InboxItem
		items.Data, left = foldAsks(items, inbox)
		inbox = left
		lists = append(lists, workLists(items, now)...)
	}
	lists = append(lists, inboxList(inbox))
	lists = append(lists, quotaList(s.stateSection("usage", &notes, &ages), now))
	queue := stateList{name: "queued launches"}
	for _, l := range launchQueue(s.o.StateDir) {
		queue.rows = append(queue.rows, stateRow(l.Kind, l.Project, l.Account, l.Why))
	}
	lists = append(lists, queue, launchList(s.stateSection("dispatch", &notes, &ages), now))
	s.stateSection("sessions", &notes, &ages)

	head := "[live state from core at " + now.Local().Format("15:04:05") + "]\n"
	for n := butlerStateRows; ; n-- {
		out := head + stateLines(lists, ages, notes, n) + "[end of live state]"
		if len(out) <= butlerStateMax {
			return out
		}
		if n == 0 {
			return head + "too long to show: read the brief\n[end of live state]"
		}
	}
}

// stateLines writes each list with at most n rows. The count is always the true one.
func stateLines(lists []stateList, ages, notes []string, n int) string {
	var b strings.Builder
	for _, l := range lists {
		fmt.Fprintf(&b, "%s (%d)", l.name, len(l.rows))
		show := l.rows[:min(n, len(l.rows))]
		if len(show) > 0 {
			b.WriteString(": " + strings.Join(show, "; "))
		}
		if more := len(l.rows) - len(show); more > 0 {
			fmt.Fprintf(&b, "; +%d more", more)
		}
		b.WriteByte('\n')
	}
	if len(ages) > 0 {
		b.WriteString("read: " + strings.Join(ages, ", ") + "\n")
	}
	if len(notes) > 0 {
		b.WriteString("not current: " + strings.Join(notes, ", ") + "\n")
	}
	return b.String()
}

// workLists splits the feed by state: moving, waiting on the owner, failed, and the rest that is open.
func workLists(sec Section, now time.Time) []stateList {
	items, _ := sec.Data.([]contract.WorkItem)
	moving, needs := stateList{name: "moving"}, stateList{name: "waits on the owner"}
	failed, rest := stateList{name: "failed"}, stateList{name: "quiet"}
	for _, it := range items {
		at := ""
		if t := clockTime(it.Since, now); t != "" {
			at = "since " + t
		}
		id := []rune(it.Source.Ref) // the first 8 characters, as every crow command takes them
		row := stateRow(it.Title, it.Project, it.Kind+" "+string(id[:min(8, len(id))]), at)
		switch it.State {
		case "working":
			moving.rows = append(moving.rows, row)
		case "needs":
			kind := it.Kind
			if kind == contract.WorkSession { // two sessions can carry the same title
				kind += " " + string(id[:min(8, len(id))])
			}
			needs.rows = append(needs.rows, stateRow(it.Title, it.Project, kind, it.Why))
		case "failed":
			failed.rows = append(failed.rows, stateRow(it.Title, it.Project, it.Kind, it.Why))
		case "sleeping", "paused", "queued", "idle":
			rest.rows = append(rest.rows, stateRow(it.Title, it.Project, it.State, ""))
		}
	}
	return []stateList{moving, needs, failed, rest}
}

// openInbox is what the inbox asks of the owner. FYI rows ask nothing and follow-ups wait on someone else.
func (s *Server) openInbox() []contract.InboxItem {
	s.mu.Lock()
	defer s.mu.Unlock()
	var out []contract.InboxItem
	if s.syncStore() != nil {
		return nil // work reports the failure
	}
	for _, it := range s.storeInbox() {
		if it.State == "open" && it.Type != "fyi" && it.Followup == nil {
			out = append(out, it)
		}
	}
	return out
}

// foldAsks puts the ask of each waiting mission on its own row and returns the asks no row of
// the feed shows, so an ask counts once.
func foldAsks(sec Section, inbox []contract.InboxItem) ([]contract.WorkItem, []contract.InboxItem) {
	src, _ := sec.Data.([]contract.WorkItem)
	items, left := slices.Clone(src), slices.Clone(inbox)
	for i := range items {
		it := &items[i]
		if it.State != "needs" {
			continue
		}
		shown := -1
		for j, r := range left {
			switch {
			case it.Kind == contract.WorkMission && r.Mission == it.Source.Ref:
				if shown < 0 || r.Created < left[shown].Created { // the feed shows the oldest one
					shown = j
				}
			case it.Kind == contract.WorkSession && r.Session != nil && sessionAsks(it.Why, r.Ask):
				shown = j
			}
		}
		if shown >= 0 {
			it.Why = left[shown].Ask
			left = slices.Delete(left, shown, shown+1)
		}
	}
	return items, left
}

// sessionAsks says whether a session's reason is this ask. The feed gives the title alone, the
// inbox "title: question".
func sessionAsks(why, ask string) bool {
	title, ok := strings.CutPrefix(why, "asks you in the Inbox: ")
	return ok && title != "" && (ask == title || strings.HasPrefix(ask, title+": "))
}

// inboxList is the asks no other line shows.
func inboxList(rows []contract.InboxItem) stateList {
	l := stateList{name: "other inbox asks"}
	for _, it := range rows {
		l.rows = append(l.rows, stateRow(it.Ask, it.Project, "", ""))
	}
	return l
}

// quotaList is the quota left per account core may use, in the order crow-usage gives them.
func quotaList(data map[string]any, now time.Time) stateList {
	l := stateList{name: "quota left, 5h/week"}
	rows, _ := data["limits"].([]any)
	for _, r := range rows {
		m, _ := r.(map[string]any)
		if in, ok := m["in_policy"].(bool); (ok && !in) || m["policy"] == "never" {
			continue
		}
		h, okH := m["remaining_5h_pct"].(float64)
		w, okW := m["remaining_week_pct"].(float64)
		name, _ := m["account"].(string)
		if name == "" {
			continue
		}
		row := clip(name, 20) + " " + pct(h, okH) + "/" + pct(w, okW)
		if at, _ := m["reset_5h_at"].(string); at != "" && okH && h < 25 {
			row += " 5h resets " + clip(at, 16)
		}
		if at, _ := m["reset_week_at"].(string); at != "" && okW && w < 10 {
			row += " week resets " + clip(at, 16)
		}
		if m["policy"] == "ask-first" {
			row += " (ask first)"
		}
		if f, _ := m["freshness"].(string); f != "" && f != "fresh" {
			row += " (" + clip(f, 10) + ")"
		}
		l.rows = append(l.rows, row)
	}
	return l
}

func pct(v float64, ok bool) string {
	if !ok {
		return "?"
	}
	return fmt.Sprintf("%.0f%%", math.Floor(v))
}

// launchList is the runs and sessions core knows, last started first.
func launchList(data map[string]any, now time.Time) stateList {
	type launch struct {
		at  time.Time
		row string
	}
	var all []launch
	for _, key := range []string{"agents", "finished"} {
		rows, _ := data[key].([]any)
		for _, r := range rows {
			m, _ := r.(map[string]any)
			str := func(k string) string { v, _ := m[k].(string); return v }
			at, err := time.Parse(time.RFC3339, str("started_at"))
			if err != nil {
				continue
			}
			title := str("title")
			if title == "" {
				title = str("label")
			}
			state := "running"
			if key == "finished" {
				if state = str("status"); state == "" {
					state = str("state")
				}
			}
			all = append(all, launch{at, clockTime(str("started_at"), now) + " " + stateRow(title, str("project"), str("account"), state)})
		}
	}
	slices.SortStableFunc(all, func(a, b launch) int { return b.at.Compare(a.at) })
	l := stateList{name: "last launches"}
	for _, x := range all {
		l.rows = append(l.rows, x.row)
	}
	return l
}

// stateSection reads one external section and says how old its data is. A section that is off,
// not loaded or failed goes to notes.
func (s *Server) stateSection(name string, notes, ages *[]string) map[string]any {
	e := s.ext[name]
	if e == nil || s.mods().sectionOff(name) {
		*notes = append(*notes, name+" switched off")
		return nil
	}
	sec := s.readExt(e)
	e.mu.Lock()
	from := e.ran.Add(-e.took) // the data is from the start of the read
	e.mu.Unlock()
	now := s.o.Now()
	switch {
	case sec.UpdatedAt == nil:
		*notes = append(*notes, name+" not loaded")
	case sec.Stale:
		*notes = append(*notes, name+" refresh failed, data of "+clockTime(*sec.UpdatedAt, now))
	default:
		*ages = append(*ages, name+" "+ageText(now.Sub(from))+" ago")
	}
	m, _ := sec.Data.(map[string]any)
	return m
}

func ageText(d time.Duration) string {
	if d = max(0, d); d < 2*time.Minute {
		return fmt.Sprintf("%ds", int(d.Seconds()))
	}
	return fmt.Sprintf("%dm", int(d.Minutes()))
}

// freshen refreshes the named sections when they are old. It waits, butlerStateWait at most, for
// the ones whose last read took less than that, and for no other.
func (s *Server) freshen(names ...string) {
	var wait []*ext
	for _, name := range names {
		e := s.ext[name]
		if e == nil || s.mods().sectionOff(name) {
			continue
		}
		now := s.o.Now()
		e.mu.Lock()
		if e.ran.IsZero() || now.Sub(e.ran) > butlerStateOld {
			e.asked = now
			s.kick(e, now)
			if e.running && !e.ran.IsZero() && e.took < butlerStateWait {
				wait = append(wait, e)
			}
		}
		e.mu.Unlock()
	}
	for end := time.Now().Add(butlerStateWait); len(wait) > 0 && time.Now().Before(end); time.Sleep(10 * time.Millisecond) {
		wait = slices.DeleteFunc(wait, func(e *ext) bool {
			e.mu.Lock()
			defer e.mu.Unlock()
			return !e.running
		})
	}
}

// stateRow is "title (a, b, c)" without the empty parts.
func stateRow(title string, parts ...string) string {
	var in []string
	for _, p := range parts {
		if p = clip(p, 40); p != "" {
			in = append(in, p)
		}
	}
	row := clip(title, 48)
	if len(in) > 0 {
		row += " (" + strings.Join(in, ", ") + ")"
	}
	return strings.TrimSpace(row)
}

// clip is one plain line of at most n characters. Angle brackets, square brackets and quotes go:
// a title can hold no tag, and cannot end the block.
func clip(text string, n int) string {
	text = strings.Map(func(r rune) rune {
		if strings.ContainsRune("<>[]\"`", r) {
			return -1
		}
		return r
	}, text)
	r := []rune(strings.Join(strings.Fields(text), " "))
	if len(r) > n {
		return strings.TrimSpace(string(r[:n-1])) + "…"
	}
	return string(r)
}

// clockTime is a time of day, with the date when it is not today.
func clockTime(ts string, now time.Time) string {
	t, err := time.Parse(time.RFC3339, ts)
	if err != nil {
		return ""
	}
	t, now = t.Local(), now.Local()
	if t.YearDay() != now.YearDay() || t.Year() != now.Year() {
		return t.Format("02/01 15:04")
	}
	return t.Format("15:04")
}
