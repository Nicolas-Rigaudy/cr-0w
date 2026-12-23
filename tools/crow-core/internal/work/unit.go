package work

import (
	"cmp"
	"math"
	"slices"
	"strings"

	"crow-core/contract"
)

// hasOpenRun says whether the feed still lists a run of the mission that is not done.
func (b *builder) hasOpenRun(mission string) bool {
	return slices.ContainsFunc(b.out, func(it contract.WorkItem) bool {
		return it.Kind == contract.WorkRun && it.Mission == mission && it.State != "done"
	})
}

// fold makes each mission one unit (item_494): its runs leave the list and become its
// attempts, with the summed cost, the budget and the round. A run without a mission keeps
// its item and lists itself as its one attempt. The done runs of a mission that left the
// feed leave with it. Rows of crow-runs give the facts (account,
// cost, cold): mission_runs holds every run of the last 30 days, agents and finished the
// ones in the feed window. It runs last: linkedMission rolls up the run items first.
func (b *builder) fold() {
	facts, live := map[string]map[string]any{}, map[string]bool{}
	runs := map[string][]string{} // run ids by mission
	for _, key := range []string{"mission_runs", "agents", "finished"} {
		for _, r := range rows(b.in.Dispatch, key) {
			id := str(r, "run_id")
			if id == "" || (key == "agents" && str(r, "kind") != "run") || (key == "finished" && live[id]) {
				continue
			}
			live[id] = live[id] || key == "agents"
			if facts[id] == nil {
				facts[id] = map[string]any{}
			}
			for k, v := range r {
				if v != nil {
					facts[id][k] = v
				}
			}
			if key == "mission_runs" {
				runs[str(r, "mission")] = append(runs[str(r, "mission")], id)
			}
		}
	}

	units := map[string]*contract.WorkItem{}
	var out []contract.WorkItem
	folded := map[string][]contract.WorkItem{}
	for _, it := range b.out {
		if it.Kind == contract.WorkRun && it.Mission != "" {
			folded[it.Mission] = append(folded[it.Mission], it)
			continue
		}
		if it.Kind == contract.WorkRun {
			f := facts[it.Source.Ref]
			it.WorkKind, it.CostUSD, it.BudgetUSD = str(f, "run_kind"), money(f, "cost_usd"), money(f, "budget_usd")
			it.Attempts = []contract.WorkAttempt{attempt(it.Source.Ref, f)}
		}
		out = append(out, it)
	}
	b.out, b.at = out, nil // places are index-aligned with the unfolded list
	for i := range out {
		if out[i].Kind == contract.WorkMission {
			units[out[i].Mission] = &out[i]
		}
	}
	for _, m := range b.in.Missions {
		if u := units[m.ID]; u != nil {
			b.unit(u, m, folded[m.ID], runs[m.ID], facts)
		}
	}
}

// unit fills a mission item from its record, its run items and the run ids of the ledger.
func (b *builder) unit(u *contract.WorkItem, m contract.Mission, items []contract.WorkItem, ledger []string, facts map[string]map[string]any) {
	u.WorkKind = m.Kind
	byRun := map[string]contract.WorkAttempt{}
	for _, id := range ledger {
		byRun[id] = attempt(id, facts[id])
	}
	for _, it := range items {
		a := attempt(it.Source.Ref, facts[it.Source.Ref])
		a.State, a.Project, a.Title, a.Why, a.Since = it.State, it.Project, it.Title, it.Why, it.Since
		a.WaitS, a.ResetsAt, a.Push, a.Land, a.OpenMR, a.Ask = it.WaitS, it.ResetsAt, it.Push, it.Land, it.OpenMR, it.Ask
		a.OverBudget = it.OverBudget
		byRun[a.Run] = a
	}
	round := m.Version
	for _, r := range m.Runs {
		a, ok := byRun[r.Run]
		if !ok {
			a = attempt(r.Run, facts[r.Run])
		}
		// The mission record is the authority on its own runs.
		a.Started, a.Ended, a.Account, a.Cold = first(r.Started, a.Started), first(deref(r.Ended), a.Ended), first(r.Account, a.Account), r.Cold
		a.OverBudget = r.OverBudget
		byRun[r.Run] = a
		round = max(round, r.Version)
	}
	for _, a := range byRun {
		u.Attempts = append(u.Attempts, a)
	}
	slices.SortFunc(u.Attempts, func(x, y contract.WorkAttempt) int {
		return cmp.Or(at(x.Started).Compare(at(y.Started)), strings.Compare(x.Run, y.Run))
	})
	for _, a := range u.Attempts {
		if a.CostUSD != nil {
			sum := *a.CostUSD
			if u.CostUSD != nil {
				sum += *u.CostUSD
			}
			sum = math.Round(sum*1e4) / 1e4
			u.CostUSD = &sum
		}
		if v := money(facts[a.Run], "budget_usd"); v != nil {
			u.BudgetUSD = v
		}
	}
	if v := m.Budget.BudgetUSD; v > 0 {
		u.BudgetUSD = &v
	}
	if IsLinked(m) {
		return // no version of its own: no round, and linkedMission rolled the runs up
	}
	u.Round = round
	if b.in.RoundsCap != nil {
		u.RoundsCap = b.in.RoundsCap(m.Kind)
	}
	// A run that needs the owner (commits to land, a question, a stall) has no row of its own:
	// its mission asks, unless the mission is already as urgent.
	for _, a := range u.Attempts {
		if a.State == "needs" && contract.WorkRank(u.State) > contract.WorkRank("needs") {
			u.State, u.Why, u.WaitS, u.ResetsAt = "needs", RunWhy(a.Why), a.WaitS, ""
		}
	}
}

// RunWhy is the Why of a mission that takes its state from one of its runs.
func RunWhy(why string) string { return contract.WorkRun + ": " + why }

// attempt reads one run from its crow-runs facts; a run with no cold flag counts as fresh.
func attempt(id string, f map[string]any) contract.WorkAttempt {
	cold, ok := f["cold"].(bool)
	return contract.WorkAttempt{Run: id, Started: str(f, "started_at"), Ended: str(f, "ended_at"),
		Account: str(f, "account"), CostUSD: money(f, "cost_usd"), Cold: cold || !ok}
}

// money is a dollar amount of a row, nil when absent.
func money(r map[string]any, k string) *float64 {
	v, ok := r[k].(float64)
	if !ok {
		return nil
	}
	return &v
}
