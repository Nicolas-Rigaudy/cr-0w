package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	tea "github.com/charmbracelet/bubbletea"
)

func projModel(w, h int) model {
	m := newModel(defaultConfig())
	m.page, m.w, m.h, m.mode = 3, w, h, "all"
	return m
}

func TestProjectsShowsListDetailAndTimeline(t *testing.T) {
	for _, sz := range [][2]int{{235, 62}, {118, 60}} {
		out := strings.ToLower(projModel(sz[0], sz[1]).View())
		for _, want := range []string{"needs you", "running or ready", "health", "left", "detail: lint", "next action", "milestone",
			"roadmap and work", "today", "worked", "time split", "▼", "◆"} {
			if !strings.Contains(out, want) {
				t.Errorf("%dx%d missing %q", sz[0], sz[1], want)
			}
		}
		if strings.Contains(out, "not wired") {
			t.Errorf("%dx%d shows a not wired box", sz[0], sz[1])
		}
	}
	out := strings.ToLower(projModel(235, 62).View())
	for _, want := range []string{"roadmap", "signals", "quiet", "→ ", "c continue", "h handoff", "sort health"} {
		if !strings.Contains(out, want) {
			t.Errorf("board missing %q", want)
		}
	}
}

func TestProjectsActionsOnlyInDetail(t *testing.T) {
	out := projModel(235, 62).View()
	if n := strings.Count(out, "continue"); n != 1 {
		t.Errorf("%d action rows, want 1", n)
	}
	m := projModel(235, 62)
	m.prjSel = 1
	if out := strings.ToLower(m.View()); !strings.Contains(out, "open mrs") || !strings.Contains(out, "acts: ") {
		t.Error("detail of a project with MRs lacks who must act")
	}
}

func TestProjectsKeys(t *testing.T) {
	m := projModel(235, 62)
	press := func(k string) {
		nm, _ := m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune(k)})
		m = nm.(model)
	}
	press("j")
	if m.prjSel != 1 {
		t.Errorf("j: card %d", m.prjSel)
	}
	for i := 0; i < 20; i++ {
		press("j")
	}
	if m.prjSel != len(m.fx.Cards)-1 {
		t.Errorf("selection ran past the cards: %d", m.prjSel)
	}
	press("c")
	if m.overlay != ovAct || m.act == nil || strings.Join(m.act.Cmd[:2], " ") != "crow term" {
		t.Errorf("c: overlay %d act %+v", m.overlay, m.act)
	}
	press("esc")
	_, n0, _ := m.projectsView().window(false)
	press("z")
	if !m.prjZoom {
		t.Error("z did not zoom")
	}
	if _, n1, _ := m.projectsView().window(false); n1 != 2*n0 {
		t.Errorf("zoom window %d days, want %d", n1, 2*n0)
	}
}

func TestProjectsModeFilter(t *testing.T) {
	m := projModel(235, 62)
	m.mode = "work"
	out := m.View()
	if !strings.Contains(out, "atlas-platform") || strings.Contains(out, "vault-plugin") {
		t.Errorf("work mode shows personal cards:\n%s", out)
	}
}

func TestProjectsLiveFromRegistry(t *testing.T) {
	reg := &registry{Projects: []regProject{
		{Name: "alpha", Short: "alpha", Scope: "work", Road: &regRoad{Done: 2, Total: 5, Current: "0.3 - Next", Exit: "tests pass", Doc: "/r/alpha.md"},
			Work: map[string]int{"2026-10-27": 3}},
		{Name: "beta", Short: "beta", Scope: "personal"},
		{Name: "gamma", Short: "gamma", Scope: "work"},
	}}
	reg.Projects[2].Release.Date, reg.Projects[2].Release.Label = "2026-12-01", "Prod launch"
	now := testNow()
	cards := projectCardsOf(now, reg,
		[]agentRow{{Name: "alpha", Group: gRunning, Short: "alpha session", Since: "3m"}},
		[]nextRow{{Project: "alpha", What: "ship it", Actor: "sam"}, {Project: "alpha", What: "write the notes", Actor: "me"}},
		[]mrRow{{Project: "alpha", Ref: "!7", Role: "REVIEWER", Author: "sam", Updated: "2026-10-27T09:00:00Z"}})
	if len(cards) != 3 {
		t.Fatalf("cards %+v", cards)
	}
	by := map[string]projCard{}
	for _, c := range cards {
		by[c.Name] = c
	}
	a, b, g := by["alpha"], by["beta"], by["gamma"]
	if a.Group != pgNeeds || a.Glyph != "needs" || a.Done != 2 || a.Of != 5 || a.Health != "no date" || len(a.MRs) != 1 || a.Work["2026-10-27"] != 3 || a.Doc != "/r/alpha.md" {
		t.Errorf("alpha %+v", a)
	}
	if n := a.lead(); n == nil || n.What != "write the notes" {
		t.Errorf("lead %+v", n)
	}
	if b.Group != pgQuiet || b.Health != "idle" {
		t.Errorf("beta %+v", b)
	}
	if g.Target.Format("2006-01-02") != "2026-12-01" || g.Mile != "Prod launch" || g.Health != "on time" || !strings.HasPrefix(g.left(now), "D-") {
		t.Errorf("gamma %+v left %q", g, g.left(now))
	}
	rows := homeProjects(now, reg, cards)
	if len(rows) != 3 || rows[0].Done != 2 || rows[0].Now != "0.3 - Next" || rows[2].Date != "Dec 1" {
		t.Errorf("home rows %+v", rows)
	}
	m := projModel(235, 62)
	m.now = now
	m.fx = &fixtures{Cards: cards, Live: true}
	out := m.View()
	for _, want := range []string{"◆ prod launch Dec 1", "no date", "3 in 5 weeks", "alpha 100%"} {
		if !strings.Contains(out, want) {
			t.Errorf("live view lacks %q:\n%s", want, out)
		}
	}
	if strings.Contains(out, "waiting on sam: ship it") {
		t.Error("an other-actor row led while the owner has one")
	}
}

func TestProjectsHealth(t *testing.T) {
	now := testNow()
	d := func(n int) time.Time { return day(now).AddDate(0, 0, n) }
	cases := []struct {
		c    projCard
		want string
	}{
		{projCard{}, "no date"},
		{projCard{Target: d(-1)}, "late"},
		{projCard{Target: d(30), Start: d(-90), Done: 1, Of: 5}, "at risk"},
		{projCard{Target: d(30), Start: d(-30), Done: 3, Of: 5}, "on time"},
		{projCard{Target: d(20), Glyph: "blocked"}, "at risk"},
	}
	for _, tc := range cases {
		if got := cardHealth(now, tc.c); got != tc.want {
			t.Errorf("%+v: %q, want %q", tc.c, got, tc.want)
		}
	}
}

func TestProjectsTimelineWindow(t *testing.T) {
	pv := projModel(235, 62).projectsView()
	pv.now = time.Date(2026, 10, 29, 14, 0, 0, 0, time.Local)
	start, days, past := pv.window(false)
	if start.Weekday() != time.Monday || days != 98 || past != 5 || start.Format("01-02") != "09-21" {
		t.Errorf("window %v %d %d", start, days, past)
	}
	if _, days, _ = pv.window(true); days != 63 {
		t.Errorf("portrait %d", days)
	}
	if _, days, past = pv.windowFit(false, 160); days != 77 || past != 5 {
		t.Errorf("fit 160 cells: %d days, %d past", days, past)
	}
}

func TestRegistryRoadDecodes(t *testing.T) {
	var reg registry
	raw := `{"projects":[{"name":"a","short":"a","scope":"work","road":{"done":2,"total":5,"current":"0.3 - Next","exit":"tests pass"}},{"name":"b","short":"b","road":null}]}`
	if err := json.Unmarshal([]byte(raw), &reg); err != nil {
		t.Fatal(err)
	}
	r := reg.Projects[0].Road
	if r == nil || r.Done != 2 || r.Total != 5 || r.Current != "0.3 - Next" || reg.Projects[1].Road != nil {
		t.Errorf("road %+v", reg.Projects)
	}
}

func TestProjectsTimelineWeeks(t *testing.T) {
	if got := barCells(16, 16, 2); got[0] != "█" || got[1] != "█" {
		t.Errorf("full on 2 rows: %q", got)
	}
	if got := barCells(1, 16, 3); got[0] != " " || got[2] == " " {
		t.Errorf("small value on 3 rows: %q", got)
	}
	out := projModel(235, 62).View()
	if !strings.Contains(strings.ToLower(out), "commits a day") || !strings.Contains(out, "0 ┤") {
		t.Error("commit chart lacks its y axis")
	}
	if hh, gap := timelineFit(8, 30); hh != 2 || gap != 0 {
		t.Errorf("fit 8 projects in 30 rows: %d %d", hh, gap)
	}
	if got := yLabels(12, 3); got[0] != "12" || got[1] != "6" || got[2] != "0" {
		t.Errorf("y labels: %q", got)
	}
	if got := yLabels(0, 3); got[0] != "" || got[1] != "" || got[2] != "0" {
		t.Errorf("y labels with no commits: %q", got)
	}
	m := projModel(235, 62)
	m.mode = "work"
	if out := m.View(); strings.Contains(out, "more in the open threads") {
		t.Error("work mode still truncates the next actions")
	}
}

func TestProjectsEditOpensTheRoadmapDoc(t *testing.T) {
	t.Setenv("EDITOR", "nvim -p")
	if c := editorCmd("/r/a.md"); strings.Join(c.Args, " ") != "nvim -p /r/a.md" {
		t.Errorf("editor args %v", c.Args)
	}
	t.Setenv("EDITOR", "")
	if c := editorCmd("/r/a.md"); strings.Join(c.Args, " ") != "vi /r/a.md" {
		t.Errorf("fallback args %v", c.Args)
	}
	m := projModel(235, 62)
	m.fx.Cards[m.prjSel].Doc = ""
	nm, cmd := m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune("e")})
	if cmd == nil {
		t.Fatal("e returned no command")
	}
	if msg, ok := cmd().(actionMsg); !ok || !strings.Contains(msg.text, "no roadmap doc") {
		t.Errorf("e without a doc: %#v", msg)
	}
	m = nm.(model)
	m.fx.Cards[m.prjSel].Doc = "/r/a.md"
	if _, cmd = m.Update(tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune("e")}); cmd == nil {
		t.Fatal("e with a doc returned no command")
	}
	nm, _ = m.Update(roadmapEditedMsg{"alpha"})
	if f := nm.(model).flash; f != "roadmap of alpha saved" {
		t.Errorf("flash %q", f)
	}
}

func TestProjectsPinnedHealth(t *testing.T) {
	reg := &registry{Projects: []regProject{{Name: "alpha", Short: "alpha", Scope: "work"}, {Name: "beta", Short: "beta", Scope: "work"}}}
	reg.Projects[0].Release.Date = "2026-12-01"
	reg.Projects[0].Health.Value, reg.Projects[0].Health.Reason, reg.Projects[0].Health.PinnedUntil = "at risk", "vendor slipped", "2026-11-03T09:00:00+00:00"
	reg.Projects[1].Release.Date = "2026-12-01"
	reg.Projects[1].Health.Value, reg.Projects[1].Health.Reason = "late", "computed only"
	by := map[string]projCard{}
	for _, c := range projectCardsOf(testNow(), reg, nil, nil, nil) {
		by[c.Name] = c
	}
	if a := by["alpha"]; a.Health != "at risk" || a.Pinned != "vendor slipped" {
		t.Errorf("pin ignored: %+v", a)
	}
	if b := by["beta"]; b.Health != "on time" || b.Pinned != "" {
		t.Errorf("unpinned value overrode the deck: %+v", b)
	}
}
