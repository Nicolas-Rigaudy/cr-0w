package mission

import (
	"time"

	"crow-core/contract"
)

// budgetRaised marks a resume note of a run the owner continued past its budget.
const budgetRaised = "budget_raised"

// Continue resumes a mission paused by its budget: the next run gets twice the mission
// budget, that run only. cdx may count the earlier spend of a continued conversation, and
// twice the budget leaves one full budget of room either way.
func (env Env) Continue(id, surface string) (contract.Mission, error) {
	m, err := env.exact(id)
	if err != nil {
		return m, err
	}
	if err := checkSurface(surface); err != nil {
		return m, err
	}
	if !m.BudgetPaused() {
		return m, failf(ErrConflict, "%s is %s; only a mission paused by its budget continues", m.ID, m.State)
	}
	open, err := env.Inbox(false)
	if err != nil {
		return m, err
	}
	for _, it := range open {
		if it.Mission == m.ID && it.Type != "fyi" {
			return m, failf(ErrConflict, "%s waits on %s; answer that row", m.ID, it.ID)
		}
	}
	if m.Budget.BudgetUSD <= 0 {
		return m, failf(ErrConflict, "%s has no budget to raise", m.ID)
	}
	ts := env.Now().Format(time.RFC3339)
	raised := 2 * m.Budget.BudgetUSD
	ad := contract.ActionData{Action: "continue", Surface: surface, BudgetUSD: &raised}
	// The raise comes first: a tick between the two events never starts the run on the old budget.
	if err := env.append(m.ID, "owner", "action", ts, ad); err != nil {
		return m, err
	}
	reason := "continued after a budget cut"
	if err := env.append(m.ID, "owner", "state", ts, contract.StateData{From: m.State, To: "queued", Reason: &reason}); err != nil {
		return m, err
	}
	return env.find(m.ID)
}
