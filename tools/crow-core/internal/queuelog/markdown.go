package queuelog

import (
	"cmp"
	"fmt"
	"strings"
	"time"
)

var titles = map[string]string{
	Returned: "While you were away",
	Stopped:  "The queue stopped",
	Needs:    "Items need you",
	Landed:   "Work landed",
	Asked:    "Queue report",
}

// Title is the heading: the trigger and the window.
func (f Figures) Title() string {
	return fmt.Sprintf("%s, %s to %s", cmp.Or(titles[f.Trigger], "Queue report"),
		parse(f.Since).Local().Format("Mon 2 Jan 15:04"), parse(f.Until).Local().Format("Mon 2 Jan 15:04"))
}

// Line is the summary code writes: the counts.
func (f Figures) Line() string {
	return fmt.Sprintf("%s, %d landed, %d waiting for you, %d failed, $%.2f.",
		plural(f.Total.Runs, "run"), len(f.Landed), len(f.Parked), len(f.Failed), f.Total.CostUSD)
}

// Markdown is the body: figures, landed, waiting, failed, then the tables.
func (f Figures) Markdown() string {
	var b strings.Builder
	t := f.Total
	fmt.Fprintf(&b, "| Runs | Done | Failed | Active time | Cost | Tokens | Decisions |\n| --- | --- | --- | --- | --- | --- | --- |\n")
	fmt.Fprintf(&b, "| %d | %d | %d | %s | %s | %s | %d |\n", t.Runs, t.Done, t.Failed, span(t.Seconds), sum(t), tokens(f.Tokens), len(f.Parked))
	list := func(title string, rows []Row, tail func(Row) string) {
		if len(rows) == 0 {
			return
		}
		fmt.Fprintf(&b, "\n## %s\n\n", title)
		for _, r := range rows {
			fmt.Fprintf(&b, "- **%s**, %s: %s\n", r.Project, name(r), tail(r))
		}
	}
	list("Landed", f.Landed, func(r Row) string { return cmp.Or(r.Outcome, "landed") + ", " + cost(r.CostUSD) + ", from " + r.Source })
	list("Waiting for you", f.Parked, func(r Row) string { return line(r.Reason) })
	list("Failed", f.Failed, func(r Row) string { return cmp.Or(r.Outcome, "failed") + ", " + cost(r.CostUSD) })
	list("Not started", f.Skipped, func(r Row) string {
		if at := parse(r.At); !at.IsZero() {
			return line(r.Reason) + ", expected " + at.Local().Format("Mon 2 Jan 15:04")
		}
		return line(r.Reason)
	})
	if len(f.Next) > 0 {
		b.WriteString("\n## Next\n\n")
		for _, n := range f.Next {
			fmt.Fprintf(&b, "- **%s**: %s\n", n.Project, line(cmp.Or(n.Item, n.Why, "nothing ready")))
		}
	}
	table := func(title, head string, gs []Group, cell func(Group) string) {
		if len(gs) == 0 {
			return
		}
		fmt.Fprintf(&b, "\n## %s\n\n| %s | Runs | Done | Failed | Active time | Cost | Mean |\n|%s\n", title, head, strings.Repeat(" --- |", 7+strings.Count(head, "|")))
		for _, g := range gs {
			fmt.Fprintf(&b, "| %s | %d | %d | %d | %s | %s | $%.2f |\n", cell(g), g.Runs, g.Done, g.Failed, span(g.Seconds), sum(g.Tally), g.MeanUSD)
		}
	}
	table("Per project", "Project | Landed | Waiting", f.Projects, func(g Group) string { return fmt.Sprintf("%s | %d | %d", g.Project, g.Landed, g.Parked) })
	table("Per kind", "Project | Kind", f.Kinds, func(g Group) string { return g.Project + " | " + g.Kind })
	table("Per source", "Source", f.Sources, func(g Group) string { return g.Source })
	if len(f.Usage) > 0 {
		b.WriteString("\n## Week quota left\n\n| Account | Before | After |\n| --- | --- | --- |\n")
		for _, u := range f.Usage {
			fmt.Fprintf(&b, "| %s | %.0f%% | %.0f%% |\n", u.Account, u.WeekBefore, u.WeekAfter)
		}
	}
	return b.String()
}

// name says what the row is about in words: the item slug or title, its number last.
func name(r Row) string {
	t := line(cmp.Or(r.Title, r.Ref, r.RunID))
	if r.Ref != "" && t != r.Ref {
		return t + " (" + r.Ref + ")"
	}
	return t
}

func line(s string) string { return strings.Join(strings.Fields(s), " ") }

func cost(c *float64) string {
	if c == nil {
		return "cost unknown"
	}
	return fmt.Sprintf("$%.2f", *c)
}

func sum(t Tally) string {
	s := fmt.Sprintf("$%.2f", t.CostUSD)
	if t.Unpriced > 0 {
		s += fmt.Sprintf(" (%d without a cost)", t.Unpriced)
	}
	return s
}

func tokens(n int64) string {
	switch {
	case n == 0:
		return "unknown"
	case n >= 1e6:
		return fmt.Sprintf("%.1fM", float64(n)/1e6)
	}
	return fmt.Sprintf("%dk", n/1000)
}

func span(sec int) string {
	d := time.Duration(sec) * time.Second
	if d >= time.Hour {
		return fmt.Sprintf("%dh%02d", int(d.Hours()), int(d.Minutes())%60)
	}
	return fmt.Sprintf("%d min", int(d.Minutes()))
}

func plural(n int, w string) string {
	if n == 1 {
		return "1 " + w
	}
	return fmt.Sprintf("%d %ss", n, w)
}
