package autopilot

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

// The reset sweep (item_528) spends quota that is about to expire. crow-runs lifts the limits of the
// account; here its extra slot joins the pool, and an ask-first account gets one Inbox ask per reset.
// Without a yes nothing starts on it. No reset is ever used here.

const sweepItems = 4 // items one ask offers at most

// Sweep is one account whose quota expires soon (crow-runs sweeps).
type Sweep struct {
	Account string    `json:"account"`
	Policy  string    `json:"policy"` // use or ask-first
	Kind    string    `json:"kind"`   // weekly or free_reset
	Until   time.Time `json:"until"`
	Left    float64   `json:"left"`  // percent of the week left
	Slots   int       `json:"slots"` // run slots it adds to the pool
	Ask     bool      `json:"ask"`   // ask-first: last 12 hours, unused, with room
}

// States of a sweep ask.
const (
	swAsking = "asking" // written before the ask goes out: a crash in between never asks twice
	swAsked  = "asked"
	swYes    = "yes"
	swNo     = "no"
)

// sweepAsk is the one ask of an ask-first account for one reset, in sweep-asks.json.
type sweepAsk struct {
	Account string    `json:"account"`
	Kind    string    `json:"kind"`
	Until   time.Time `json:"until"`
	State   string    `json:"state"`
	Ask     string    `json:"ask,omitempty"`
	Items   []string  `json:"items"` // project/ref: a yes starts these and no other
}

func (s Store) sweepsFile() string { return filepath.Join(s.dir(), "sweep-asks.json") }

func (s Store) loadSweeps() ([]*sweepAsk, error) {
	var out []*sweepAsk
	b, err := os.ReadFile(s.sweepsFile())
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err == nil {
		err = json.Unmarshal(b, &out)
	}
	if err != nil {
		return nil, fmt.Errorf("%s: %w", s.sweepsFile(), err)
	}
	return out, nil
}

func (s Store) saveSweeps(asks []*sweepAsk) error {
	b, err := json.MarshalIndent(asks, "", "  ")
	if err != nil {
		return err
	}
	return writeFile(s.sweepsFile(), append(b, '\n'))
}

// of tells whether the ask is about this reset: its time moves a little between readings.
func (a *sweepAsk) of(s Sweep) bool {
	return a.Account == s.Account && a.Kind == s.Kind && a.Until.Sub(s.Until).Abs() < 12*time.Hour
}

// sweep adds the slots of the sweeps to the pool, offers the ask-first accounts and starts what the
// owner said yes to.
func (t *tick) sweep(on []string) error {
	if t.d.Sweeps == nil {
		return nil
	}
	list, err := t.d.Sweeps()
	if err != nil {
		return err
	}
	asks, err := t.st.loadSweeps()
	if err != nil {
		return err
	}
	var errs []error
	for _, s := range list {
		if s.Policy == "use" {
			t.max += s.Slots
		}
		if s.Policy != "ask-first" || !t.d.Now().Before(s.Until) {
			continue
		}
		i := slices.IndexFunc(asks, func(a *sweepAsk) bool { return a.of(s) })
		if i < 0 {
			if s.Ask {
				asks, err = t.offerSweep(on, s, asks)
				errs = append(errs, err)
			}
			continue
		}
		a := asks[i]
		if a.State == swAsked && t.d.AskState != nil {
			r, err := t.d.AskState(a.Ask)
			if err != nil {
				errs = append(errs, fmt.Errorf("ask %s: %w", a.Ask, err))
				continue
			}
			if r.State != "answered" && r.State != "dropped" {
				continue
			}
			a.State = swNo
			if r.State == "answered" && saysYes(r) {
				a.State = swYes
			}
			if err := t.st.saveSweeps(asks); err != nil {
				errs = append(errs, err)
				continue
			}
		}
		if a.State == swYes {
			t.max += s.Slots
			errs = append(errs, t.startSweep(on, s.Account, a.Items))
		}
	}
	return errors.Join(errs...)
}

// sweepable is the project's unattended items that may start at this hour, bound to the account.
func (t *tick) sweepable(project, account string) ([]Item, error) {
	var out []Item
	for _, it := range t.free(project) {
		w, err := t.flags.closed(it, t.d.Now())
		if err != nil {
			return nil, err
		}
		if w == nil && (it.Gate == "" || it.Gate == GateUnattended) {
			it.Account = account
			out = append(out, it)
		}
	}
	return out, nil
}

// offerSweep posts the ask of one reset, with the first items the account could take.
func (t *tick) offerSweep(on []string, s Sweep, asks []*sweepAsk) ([]*sweepAsk, error) {
	if t.d.PostAsk == nil {
		return asks, nil
	}
	var items []Item
	for _, p := range on {
		free, err := t.sweepable(p, s.Account)
		if err != nil {
			return asks, err
		}
		err = look(t.d, free, func(it Item, fit Fit) (bool, error) {
			if len(items) < sweepItems && fit.OK {
				items = append(items, it)
			}
			return len(items) == sweepItems, nil
		})
		if err != nil {
			return asks, err
		}
	}
	if len(items) == 0 {
		return asks, nil
	}
	a := &sweepAsk{Account: s.Account, Kind: s.Kind, Until: s.Until, State: swAsking}
	project, lines := items[0].Project, []string{}
	for _, it := range items {
		a.Items = append(a.Items, key(it.Project, it.Ref))
		lines = append(lines, fmt.Sprintf("- %s (%s, %s)", it.Title, it.Project, cmp.Or(itemNum.FindString(it.Ref), it.Ref)))
		if it.Project != project {
			project = ""
		}
	}
	old := slices.DeleteFunc(slices.Clone(asks), func(o *sweepAsk) bool { return t.d.Now().Sub(o.Until) > 14*24*time.Hour })
	if err := t.st.saveSweeps(append(old, a)); err != nil {
		return asks, err
	}
	end, what := "its reset at ", "The quota left then is lost."
	if s.Kind == "free_reset" {
		end, what = "its free reset expires ", "The free reset stays yours to use by hand."
	}
	count, these := "1 item", "this item"
	if n := len(items); n > 1 {
		count, these = fmt.Sprintf("%d items", n), fmt.Sprintf("these %d items", n)
	}
	id, err := t.d.PostAsk(AskDoc{
		Project: project,
		Title:   fmt.Sprintf("%s has %.0f%% left until %s%s: run %s?", s.Account, s.Left, end, s.Until.Local().Format("Mon 15:04"), count),
		Summary: fmt.Sprintf("%s is an ask-first account and nobody uses it now. %s\n%s", s.Account, what, strings.Join(lines, "\n")),
		Question: fmt.Sprintf("Run %s on %s before %s?", these, s.Account,
			s.Until.Local().Format("Mon 2 Jan 15:04")),
		Options: []AskOption{
			{"Run them", "They start in the background as slots free up, until that time. Nothing else runs on the account."},
			{"Leave it", "Nothing runs on the account. The question does not come back for this reset."},
		},
		Recommend: 1,
	})
	if err != nil {
		return asks, errors.Join(err, t.st.saveSweeps(asks)) // no ask went out: the next tick tries again
	}
	a.State, a.Ask = swAsked, id
	asks = append(old, a)
	return asks, t.st.saveSweeps(asks)
}

// startSweep starts the approved items the account can take now.
func (t *tick) startSweep(on []string, account string, approved []string) error {
	for {
		var items []Item
		for _, p := range on {
			free, err := t.sweepable(p, account)
			if err != nil {
				return err
			}
			for _, it := range free {
				if slices.Contains(approved, key(it.Project, it.Ref)) {
					items = append(items, it)
				}
			}
		}
		if len(items) == 0 {
			return nil
		}
		if started, err := t.first(items); !started || err != nil {
			return err
		}
	}
}
